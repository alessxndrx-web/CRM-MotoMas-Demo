import type { LoginAttemptBucket, Prisma } from "@prisma/client";
import { createHmac, randomInt } from "node:crypto";
import { isIP } from "node:net";

import { authenticate } from "@/server/auth/user-store";
import { getPrisma, isDatabaseConfigured } from "@/server/db/prisma";

export function isLoginThrottleEnabled(): boolean {
  return process.env.AUTH_LOGIN_THROTTLE_ENABLED === "true" && isDatabaseConfigured();
}

export function trustedLoginIp(requestHeaders: Pick<Headers, "get">): string | null {
  const header = process.env.AUTH_LOGIN_IP_HEADER?.trim();
  if (!header || !/^[\w-]+$/.test(header)) return null;
  const value = requestHeaders.get(header)?.trim();
  if (!value) return null;
  const family = isIP(value);
  if (family === 4) return value;
  if (family === 6 && !value.includes("%")) {
    return new URL(`http://[${value}]`).hostname.slice(1, -1);
  }
  return null;
}

function setting(raw: string | undefined, fallback: number, max: number): number {
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const value = Number(raw);
  return value >= 1 && value <= max ? value : fallback;
}

type Scope = "email" | "ip";
type Limits = { attempts: number; windowMs: number; blockMs: number };

function bucketKey(scope: Scope, value: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`motomas/login-throttle/v1/${scope}/${value}`)
    .digest("hex");
}

async function lockBucket(tx: Prisma.TransactionClient, key: string): Promise<LoginAttemptBucket> {
  // The upsert locks the row even on the first request from a new account or IP.
  const [bucket] = await tx.$queryRaw<LoginAttemptBucket[]>`
    INSERT INTO login_attempt_buckets (key, expires_at)
    VALUES (${key}, CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
    ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key
    RETURNING key, attempts, blocked, expires_at AS "expiresAt"
  `;
  return bucket;
}

function blocked(bucket: LoginAttemptBucket, now: Date): boolean {
  return bucket.blocked && bucket.expiresAt > now;
}

async function consume(
  tx: Prisma.TransactionClient,
  bucket: LoginAttemptBucket,
  now: Date,
  limits: Limits,
  scope: Scope,
) {
  const expired = bucket.attempts === 0 || bucket.expiresAt <= now;
  const attempts = expired ? 1 : bucket.attempts + 1;
  const locked = attempts >= limits.attempts;
  const expiresAt = locked
    ? new Date(now.getTime() + limits.blockMs)
    : expired ? new Date(now.getTime() + limits.windowMs) : bucket.expiresAt;

  await tx.loginAttemptBucket.update({
    where: { key: bucket.key },
    data: { attempts, blocked: locked, expiresAt },
  });
  if (locked) {
    await tx.userAuditLog.create({ data: {
      action: "AUTH_LOGIN_THROTTLED",
      targetType: "AuthLogin",
      description: scope === "email" ? "Límite por cuenta." : "Límite por IP.",
    } });
  }
}

export async function authenticateWithThrottle(email: string, password: string, ip: string | null) {
  const secret = process.env.SESSION_SECRET ?? (process.env.NODE_ENV === "production" ? null : "motomas-local-login-buckets");
  if (!secret) throw new Error("SESSION_SECRET is required for login throttling.");
  const windowMs = setting(process.env.AUTH_LOGIN_WINDOW_SECONDS, 900, 86_400) * 1000;
  const blockMs = setting(process.env.AUTH_LOGIN_BLOCK_SECONDS, 900, 86_400) * 1000;
  const emailLimit = setting(process.env.AUTH_LOGIN_EMAIL_ATTEMPTS, 8, 1_000);
  const ipLimit = setting(process.env.AUTH_LOGIN_IP_ATTEMPTS, 100, 10_000);
  const db = getPrisma();

  // Bounded cleanup uses its own statement so it releases locks before authentication.
  if (randomInt(16) === 0) {
    await db.$executeRaw`
      DELETE FROM login_attempt_buckets WHERE key IN (
        SELECT key FROM login_attempt_buckets
        WHERE expires_at <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
        ORDER BY expires_at LIMIT 128 FOR UPDATE SKIP LOCKED
      )
    `;
  }

  return db.$transaction(async (tx) => {
    if (ip) {
      const ipBucket = await lockBucket(tx, bucketKey("ip", ip, secret));
      const now = new Date();
      if (blocked(ipBucket, now)) return null;
      await consume(tx, ipBucket, now, { attempts: ipLimit, windowMs, blockMs }, "ip");
    }

    const account = await lockBucket(tx, bucketKey("email", email, secret));
    if (blocked(account, new Date())) return null;
    const user = await authenticate(email, password, tx);
    if (user) {
      await tx.loginAttemptBucket.delete({ where: { key: account.key } });
    } else {
      await consume(tx, account, new Date(), { attempts: emailLimit, windowMs, blockMs }, "email");
    }
    return user;
  });
}
