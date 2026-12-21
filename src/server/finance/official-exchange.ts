import { Prisma } from "@prisma/client";

import { inFunctionalCurrency } from "@/server/finance/accounting-values";
import type { SupportedCurrency } from "@/shared/operating-currencies";

const officialRates = [
  { year: "2026", nioPerUsd: "36.6243", evidence: "https://bcn.gob.ni/node/10376" },
  { year: "2027", nioPerUsd: "36.6243", evidence: "https://bcn.gob.ni/divulgacion-prensa/bcn-informa-tasa-de-deslizamiento-tipo-de-cambio-cordoba-al-dolar-de-los-estados" },
];

const nicaraguaDate = new Intl.DateTimeFormat("en-CA", { year: "numeric", timeZone: "America/Managua" });

export function officialCurrencyConversion(
  amount: Prisma.Decimal,
  currency: SupportedCurrency,
  functionalCurrency: SupportedCurrency,
  date: Date,
) {
  if (currency === functionalCurrency) {
    return { exchangeRate: new Prisma.Decimal(1), functionalTotal: amount, evidence: null };
  }
  const official = officialRates.find(({ year }) => year === nicaraguaDate.format(date));
  if (!official) return null;
  const nioPerUsd = new Prisma.Decimal(official.nioPerUsd);
  const exchangeRate = currency === "USD" ? nioPerUsd : new Prisma.Decimal(1).div(nioPerUsd).toDecimalPlaces(6);
  return { exchangeRate, functionalTotal: inFunctionalCurrency(amount, exchangeRate), evidence: official.evidence };
}
