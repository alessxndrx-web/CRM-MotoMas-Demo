import { Prisma } from "@prisma/client";

import { crmFinanceKinds, type CrmFinanceDraft } from "@/server/finance/crm/shared";

export function hasCrmDraftIdentity(input: unknown): input is Pick<CrmFinanceDraft, "kind" | "requestKey"> {
  if (typeof input !== "object" || input === null) return false;
  const { kind, requestKey } = input as Record<string, unknown>;
  return typeof kind === "string" && Object.hasOwn(crmFinanceKinds, kind) &&
    typeof requestKey === "string" && requestKey.length >= 16 && requestKey.length <= 80;
}

export function crmMoney(value: string, positive = true) {
  if (typeof value !== "string" || !/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
    throw new Error("Importe inválido; usa hasta dos decimales.");
  }
  const amount = new Prisma.Decimal(value);
  if (amount.gt("9999999999.99") || (positive && amount.lte(0))) {
    throw new Error("Importe fuera de rango.");
  }
  return amount;
}

export function crmDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Fecha inválida.");
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Fecha inválida.");
  }
  return date;
}
