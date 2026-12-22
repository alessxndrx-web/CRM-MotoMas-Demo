import type { Prisma } from "@prisma/client";

/**
 * Patch CRM-INT1 — el lead cambia de manos, y queda escrito.
 *
 * Una sola función para el alta con vendedor y para la reasignación, porque
 * las dos tienen que dejar la misma huella: el puntero vivo del lead, sus dos
 * fechas y una fila nueva en `LeadAssignment`. Nunca se reescribe una fila de
 * la historia.
 *
 * `firstAssignedAt` sólo se fija cuando esta es de verdad la primera
 * asignación: un lead que ya tenía vendedor antes de este parche no tiene
 * fecha inicial conocida, y reasignarlo hoy no la convierte en «hoy».
 *
 * La actualización lleva el vendedor anterior en el `where`: si otra persona
 * lo reasignó entre la lectura y la escritura, no se pisa su cambio.
 */
export async function recordLeadAssignment(
  tx: Prisma.TransactionClient,
  input: {
    lead: {
      id: string;
      branchId: string;
      status: string;
      assignedSellerId: string | null;
      firstAssignedAt: Date | null;
    };
    sellerId: string;
    assignedById: string;
  },
): Promise<boolean> {
  const now = new Date();
  const { lead } = input;
  const updated = await tx.lead.updateMany({
    where: { id: lead.id, assignedSellerId: lead.assignedSellerId },
    data: {
      assignedSellerId: input.sellerId,
      assignedAt: now,
      firstAssignedAt:
        lead.firstAssignedAt ?? (lead.assignedSellerId ? null : now),
      status: lead.status === "NUEVO_LEAD" ? "ASIGNADO" : undefined,
    },
  });
  if (updated.count === 0) return false;

  await tx.leadAssignment.create({
    data: {
      leadId: lead.id,
      branchId: lead.branchId,
      sellerId: input.sellerId,
      previousSellerId: lead.assignedSellerId,
      assignedById: input.assignedById,
      assignedAt: now,
    },
  });
  return true;
}
