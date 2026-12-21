export type AutoPostingMode = "off" | "preview" | "transition" | "strict";

export function autoPostingMode(): AutoPostingMode {
  if (process.env.ENABLE_AUTO_POSTING !== "true") return "off";
  const mode = process.env.AUTO_POSTING_MODE;
  return mode === "strict" || mode === "transition" ? mode : "preview";
}

export function enforcePosCatalogPricing() {
  return process.env.POS_ENFORCE_CATALOG_PRICING === "true" || autoPostingMode() !== "off";
}
