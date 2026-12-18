import { getPrisma } from "@/server/db/prisma";
import type { Prisma } from "@prisma/client";

export async function activeLines(db: Prisma.TransactionClient = getPrisma()) {
  const configured = await db.messagingLine.findMany({
    select: { id: true, label: true, branchId: true, enabled: true },
    orderBy: { id: "asc" },
  });
  // Preserve the server's original single number only until the first explicit registry entry.
  const id = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!configured.length && id)
    return [{ id, label: "Línea principal", branchId: null, enabled: true }];
  return configured.filter((l) => l.enabled);
}
export async function branchLines(
  branchId: string,
  db: Prisma.TransactionClient = getPrisma(),
) {
  return (await activeLines(db)).filter(
    (l) => !l.branchId || l.branchId === branchId,
  );
}
