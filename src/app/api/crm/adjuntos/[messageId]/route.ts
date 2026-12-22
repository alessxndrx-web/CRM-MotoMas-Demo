import { getCurrentUserSession } from "@/server/auth/context";
import { getCrmScopeForUser, canOperateCrm } from "@/server/auth/access";
import { customerScopeFilter } from "@/server/crm/queries";
import { authoredLeadMessages } from "@/server/crm/scope";
import { getPrisma } from "@/server/db/prisma";
import { branchLines } from "@/server/whatsapp/lines";
import { fetchMedia } from "@/server/whatsapp/client";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ messageId: string }> },
) {
  const s = await getCurrentUserSession();
  const missing = () =>
    new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  if (!s || !canOperateCrm(s.roleEnum)) return missing();
  const crmScope = getCrmScopeForUser(s.roleEnum, s.branchId, s.uid);
  const scope = await customerScopeFilter(crmScope);
  if (!scope) return missing();
  const db = getPrisma();
  const { messageId: id } = await params;
  const m = await db.whatsAppMessage.findFirst({
    where: { id, ...authoredLeadMessages(crmScope), customer: { is: { AND: [scope, { archivedAt: null }] } } },
    select: {
      mediaId: true,
      businessNumberId: true,
      customer: { select: { branchId: true } },
    },
  });
  if (
    !m?.mediaId ||
    !m.businessNumberId ||
    !m.customer ||
    !(await branchLines(m.customer.branchId)).some(
      (l) => l.id === m.businessNumberId,
    )
  )
    return missing();
  await db.userAuditLog.create({
    data: {
      actorUserId: s.uid,
      targetId: id,
      targetType: "WhatsAppMessage",
      action: "MEDIA_REQUESTED",
    },
  });
  try {
    const content = await fetchMedia(m.businessNumberId, m.mediaId);
    if (!content)
      return new Response(
        "Adjunto no disponible, vencido o fuera de los formatos admitidos.",
        { status: 410 },
      );
    return new Response(content.bytes, {
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment; filename=adjunto." + content.ext,
      },
    });
  } catch {
    return new Response("No se pudo recuperar el adjunto.", { status: 502 });
  }
}
