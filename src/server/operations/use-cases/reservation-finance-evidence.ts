import { Prisma } from "@prisma/client";

export async function unmatchedReservationPayment(
  tx: Prisma.TransactionClient,
  sale: { reservationId: string; branchId: string; customerId: string },
  payments: { currency: string | null; reference: string | null; amount: Prisma.Decimal }[],
) {
  const [requests, proofs] = await Promise.all([
    tx.paymentRequest.findMany({
      where: { ...sale, status: "PAGADA" }, select: { requestNumber: true, amount: true, currency: true },
    }),
    tx.reservationPaymentProof.findMany({
      where: { reservationId: sale.reservationId, status: "APROBADO" },
      select: { id: true, amount: true, currency: true, reference: true },
    }),
  ]);
  const claims = [
    ...requests.map((request) => ({ ...request, id: request.requestNumber, reference: request.requestNumber })),
    ...proofs,
  ];
  const unmatched = claims.find(({ reference, currency, amount }) => !reference || !currency || !amount?.gt(0) ||
    !payments.filter((payment) => payment.reference === reference && payment.currency === currency)
      .reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0)).equals(amount));
  return unmatched ? `Concilia el pago ${unmatched.reference ?? unmatched.id} con Caja. Valida su referencia, importe y moneda.` : null;
}
