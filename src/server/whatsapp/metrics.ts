import { Prisma } from "@prisma/client";
import { getPrisma } from "@/server/db/prisma";
import { getCurrentUserSession } from "@/server/auth/context";
import { activeLines } from "@/server/whatsapp/lines";

type Stats = { answered: number; pending: number; seconds: number | null };
export async function attentionStats(lineId?: string) {
  const s = await getCurrentUserSession();
  if (!s || !["GERENTE", "ADMIN"].includes(s.roleEnum)) return null;
  const db = getPrisma();
  const branch =
    s.roleEnum === "ADMIN"
      ? null
      : await db.branch.findFirst({
          where: { isActive: true, code: s.branchId },
          select: { id: true },
        });
  if (!branch && s.roleEnum !== "ADMIN") return null;
  const allowed = (await activeLines()).filter(
    (l) =>
      (!lineId || l.id === lineId) &&
      (!branch || !l.branchId || l.branchId === branch.id),
  );
  const since = new Date(Date.now() - 30 * 86400000);
  const reviews = await db.deskReview.groupBy({
    by: ["kind"],
    where: {
      createdAt: { gte: since },
      customer: { archivedAt: null, branchId: branch?.id },
    },
    _count: true,
  });
  const result = allowed.length
    ? await db.$queryRaw<Stats[]>(Prisma.sql`
 WITH events AS (
 SELECT m.customer_id,m."businessNumberId",m.created_at,m.direction,c."deskClosed"
 FROM whatsapp_messages m JOIN customers c ON c.id=m.customer_id
 WHERE m.created_at>=${since} AND c.archived_at IS NULL
 ${branch ? Prisma.sql`AND c.branch_id=${branch.id}` : Prisma.empty}
 AND m."businessNumberId" IN (${Prisma.join(allowed.map((l) => l.id))})
 AND (m.direction='ENTRANTE' OR (m.status IN ('ENVIADO','ENTREGADO','LEIDO') AND
 (m.origin='APP' OR (m.origin='CRM' AND m."senderId" IS NOT NULL))))
 ), times AS (
 SELECT *,min(created_at) FILTER(WHERE direction='ENTRANTE') OVER(PARTITION BY customer_id,"businessNumberId") AS first_in
 FROM events
 ), pairs AS (
 SELECT customer_id,"businessNumberId","deskClosed",first_in,
 min(created_at) FILTER(WHERE direction='SALIENTE' AND created_at>=first_in) AS first_out,
 max(created_at) FILTER(WHERE direction='ENTRANTE') AS last_in,
 max(created_at) FILTER(WHERE direction='SALIENTE') AS last_out
 FROM times WHERE first_in IS NOT NULL GROUP BY 1,2,3,4
 )
 SELECT count(first_out)::int AS answered,
 count(*) FILTER(WHERE NOT "deskClosed" AND (last_out IS NULL OR last_out<last_in))::int AS pending,
 round(avg(extract(epoch FROM (first_out-first_in))))::int AS seconds FROM pairs`)
    : [];
  return {
    answered: result[0]?.answered ?? 0,
    pending: result[0]?.pending ?? 0,
    seconds: result[0]?.seconds ?? null,
    complaints: reviews.find((r) => r.kind === "Queja")?._count ?? 0,
    evaluations: reviews.find((r) => r.kind === "Evaluación")?._count ?? 0,
  };
}
