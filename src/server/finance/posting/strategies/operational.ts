import { Prisma } from "@prisma/client";

import { componentsForEvent } from "@/server/finance/account-mapping/shared";
import type { PostingComponentAmount, PostingEventValue } from "@/server/finance/posting/shared";
import type { PostingStrategy } from "@/server/finance/posting/strategy";

/** A monetary fact is serialized in the source transaction with two decimal places. */
function operationalStrategy(event: PostingEventValue, description: string): PostingStrategy<PostingComponentAmount[]> {
  const allowed = componentsForEvent(event);
  return {
    event,
    description,
    parse(value) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
      const source = value as Record<string, unknown>;
      if (Object.keys(source).some((key) => !allowed.some((component) => component === key))) return null;
      const result: PostingComponentAmount[] = [];
      for (const component of allowed) {
        const amount = source[component];
        if (amount === undefined) continue;
        if (typeof amount !== "string" || !/^\d{1,10}\.\d{2}$/.test(amount)) return null;
        const parsed = new Prisma.Decimal(amount);
        if (parsed.gt(0)) result.push({ component, amount: parsed.toNumber() });
      }
      return result.length ? result : null;
    },
    plan: (payload) => payload,
  };
}

export const operationalStrategies = [
  operationalStrategy("VENTA_MOTO_ENTREGA", "Entrega de motocicleta vendida"),
  operationalStrategy("POS_VENTA", "Venta de repuestos POS"),
  operationalStrategy("POS_DEVOLUCION", "Devolución de repuestos POS"),
  operationalStrategy("POS_RECEPCION", "Recepción de mercancía POS"),
  operationalStrategy("POS_CIERRE", "Diferencia de caja POS"),
];
