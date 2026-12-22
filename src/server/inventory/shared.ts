import type { MotorcycleCompany } from "@prisma/client";

export const motorcycleCompanies = ["MOTOMAS", "GM_MOTOS"] as const satisfies readonly MotorcycleCompany[];
export const motorcycleCompanyLabels: Record<MotorcycleCompany, string> = {
  MOTOMAS: "MotoMas",
  GM_MOTOS: "GM Motos",
};

export function isMotorcycleCompany(value: unknown): value is MotorcycleCompany {
  return motorcycleCompanies.some((company) => company === value);
}

export function companyLabel(company: MotorcycleCompany | null) {
  return company ? motorcycleCompanyLabels[company] : "Sin identificar";
}

/**
 * Pure, client-safe inventory types and constants. No database import here so
 * client components can use the DTO shapes and the egress reason catalog.
 */

export type MotorcycleUnitStatusValue =
  | "AVAILABLE"
  | "RESERVED"
  | "IN_TRANSFER"
  | "SOLD"
  | "DELIVERED"
  | "EXITED"
  | "CANCELLED";

export const unitStatusLabels: Record<MotorcycleUnitStatusValue, string> = {
  AVAILABLE: "Disponible",
  RESERVED: "Reservada",
  IN_TRANSFER: "En traslado",
  SOLD: "Vendida",
  DELIVERED: "Entregada",
  EXITED: "Dada de baja",
  CANCELLED: "Cancelada",
};

export type InventoryUnitDTO = {
  id: string;
  name: string;
  brand: string;
  model: string;
  year: number;
  chassisNumber: string;
  engineNumber: string | null;
  color: string | null;
  status: MotorcycleUnitStatusValue;
  branchCode: string | null;
  branchName: string;
  company: MotorcycleCompany | null;
  inventoryCompany: MotorcycleCompany | null;
  entryDate: string;
  exitDate: string | null;
};

export type InventoryMovementDTO = {
  id: string;
  type: string;
  typeLabel: string;
  date: string;
  reason: string;
  notes: string | null;
  unitChassis: string;
  unitName: string;
  branchName: string;
  createdByName: string;
  company: MotorcycleCompany | null;
  inventoryCompany: MotorcycleCompany | null;
  previousInventoryCompany: MotorcycleCompany | null;
};

export const movementTypeLabels: Record<string, string> = {
  INGRESO: "Ingreso",
  EGRESO: "Egreso",
  RESERVA: "Reserva",
  VENTA: "Venta",
  ENTREGA: "Entrega",
  TRASLADO_SALIDA: "Traslado (salida)",
  TRASLADO_ENTRADA: "Traslado (entrada)",
  AJUSTE: "Ajuste",
};

export const egressReasons = [
  { value: "SOLD", label: "Venta", status: "SOLD", movement: "VENTA" },
  { value: "DELIVERED", label: "Entrega", status: "DELIVERED", movement: "ENTREGA" },
  { value: "ADJUSTMENT", label: "Ajuste de inventario", status: "EXITED", movement: "AJUSTE" },
  { value: "CANCELLED", label: "Cancelación", status: "CANCELLED", movement: "EGRESO" },
  { value: "OTHER", label: "Otro / baja", status: "EXITED", movement: "EGRESO" },
] as const;

export type EgressReasonValue = (typeof egressReasons)[number]["value"];

export function egressReasonConfig(value: string) {
  return egressReasons.find((reason) => reason.value === value) ?? null;
}
