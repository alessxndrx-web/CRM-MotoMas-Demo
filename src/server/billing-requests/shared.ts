import type { MotorcycleBillingStatus } from "@prisma/client";

export const billingGifts = ["Casco", "GPS", "Descuento", "Aceite"] as const;
export const billingStatusLabels: Record<MotorcycleBillingStatus, string> = {
  PENDING: "Pendiente en Caja",
  DRAFT: "Factura en borrador",
  ISSUED: "Factura emitida · baja registrada",
  PROVISIONAL: "Constancia provisional emitida",
  CANCELLED: "Cancelada",
};
