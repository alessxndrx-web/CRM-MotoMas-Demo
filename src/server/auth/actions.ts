"use server";

import { cookies, headers } from "next/headers";

import { getDefaultRouteForSession } from "@/shared/operations-home";
import type { DemoSession } from "@/features/operations/types";
import { toDemoSession } from "@/server/auth/roles";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
} from "@/server/auth/session";
import { authenticate } from "@/server/auth/user-store";
import { authenticateWithThrottle, isLoginThrottleEnabled, trustedLoginIp } from "@/server/auth/login-throttle";

export type LoginResult =
  | { ok: true; session: DemoSession; redirectTo: string }
  | { ok: false; error: string };

export async function loginAction(input: {
  email: string;
  password: string;
}): Promise<LoginResult> {
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input?.password === "string" ? input.password : "";

  if (!email || !password) {
    return { ok: false, error: "Ingresa tu correo y contraseña." };
  }
  if (email.length > 254 || password.length > 1024) {
    return { ok: false, error: "Correo o contraseña incorrectos." };
  }

  let user;
  try {
    if (isLoginThrottleEnabled()) {
      const ip = trustedLoginIp(await headers());
      user = await authenticateWithThrottle(email, password, ip);
    } else {
      user = await authenticate(email, password);
    }
  } catch {
    return {
      ok: false,
      error:
        "No se pudo validar el acceso. Revisa la conexión a la base de datos.",
    };
  }

  if (!user) {
    return { ok: false, error: "Correo o contraseña incorrectos." };
  }

  const session = toDemoSession({
    userId: user.id,
    name: user.name,
    role: user.role,
    branchCode: user.branchCode,
  });

  const token = await createSessionToken({
    uid: user.id,
    email: user.email,
    name: user.name,
    role: session.role,
    roleEnum: user.role,
    branchId: session.branchId,
    branchName: session.branchName,
    sessionVersion: user.sessionVersion,
  });

  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  return {
    ok: true,
    session,
    redirectTo: getDefaultRouteForSession(session),
  };
}

export async function logoutAction(): Promise<{ ok: true }> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  return { ok: true };
}
