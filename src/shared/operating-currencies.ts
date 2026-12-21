export const supportedCurrencies = ["NIO", "USD"] as const;
export type SupportedCurrency = (typeof supportedCurrencies)[number];

export function isSupportedCurrency(value: string): value is SupportedCurrency {
  return (supportedCurrencies as readonly string[]).includes(value);
}
