// CustomerFile.lender stores the catalog in display order. Null means unknown.
export const lenders = [
  "Credex",
  "CrediFacil",
  "Instacredit",
  "Kuvica",
  "Unicomer",
  "IMG",
  "Lafise",
  "Mi credito",
  "Flexi",
] as const;
export const noLender = "No aplica";
export function validLenders(value: unknown): value is string {
  if (value === noLender) return true;
  if (typeof value !== "string" || !value || value.length > 500) return false;
  const selected = value.split(", ");
  return lenders.filter((x) => selected.includes(x)).join(", ") === value;
}
