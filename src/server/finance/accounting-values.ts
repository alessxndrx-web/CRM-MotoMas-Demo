import { Prisma } from "@prisma/client";

export function parseDocumentExchangeRate(value: unknown): Prisma.Decimal | null {
  if (typeof value !== "string" || !/^\d{1,8}(\.\d{1,6})?$/.test(value)) return null;
  return new Prisma.Decimal(value);
}

export function isHistoricalExchangeRate(rate: Prisma.Decimal): boolean {
  return rate.gt(0) && rate.decimalPlaces() <= 6;
}

export function matchesFunctionalRate(currency: string, functional: string, rate: Prisma.Decimal): boolean {
  return currency !== functional || rate.equals(1);
}

export function inFunctionalCurrency(amount: Prisma.Decimal, rate: Prisma.Decimal): Prisma.Decimal {
  return amount.times(rate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function taxRuleIsEffective(
  rule: { effectiveFrom: Date; effectiveTo: Date | null },
  date: Date,
): boolean {
  return rule.effectiveFrom <= date && (!rule.effectiveTo || rule.effectiveTo >= date);
}

export function taxOnBase(base: Prisma.Decimal, rate: Prisma.Decimal): Prisma.Decimal {
  return base.times(rate).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
