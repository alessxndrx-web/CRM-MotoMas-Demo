import { Prisma } from "@prisma/client";

import type { MarketingScope } from "@/server/auth/access";
import { getPrisma } from "@/server/db/prisma";
import { resolveMetaAdDatePresetRange, type MetaAdDatePresetValue } from "@/server/meta-ads/shared";

type Attribution = "determinista" | "estimada" | "origen_desconocido" | "no_atribuida";
type RawRow = {
  attribution: Attribution;
  currency: string | null;
  sales: number;
  knownRevenue: number;
  knownMargin: number;
  revenue: Prisma.Decimal | null;
  margin: Prisma.Decimal | null;
};

export async function getMotorcycleAttribution(
  scope: MarketingScope,
  preset: MetaAdDatePresetValue,
  includeFinance: boolean,
) {
  if (scope.level === "none") return [];
  const prisma = getPrisma();
  const range = resolveMetaAdDatePresetRange(preset);
  const branch = scope.level === "branch"
    ? await prisma.branch.findUnique({ where: { code: scope.branchCode }, select: { id: true } })
    : null;
  if (scope.level === "branch" && !branch) return [];
  const branchSql = branch ? Prisma.sql`AND s.branch_id = ${branch.id}` : Prisma.empty;
  const financeColumns = includeFinance && scope.level === "global"
    ? Prisma.sql`f.currency, f.subtotal AS revenue,
        CASE WHEN u.acquisition_currency = f.currency AND u.acquisition_cost > 0
             THEN f.subtotal - u.acquisition_cost END AS margin`
    : Prisma.sql`NULL::text AS currency, NULL::numeric AS revenue, NULL::numeric AS margin`;
  const financeJoins = includeFinance && scope.level === "global"
    ? Prisma.sql`LEFT JOIN motorcycle_sale_finance f ON f.sale_id = s.id
                 JOIN motorcycle_units u ON u.id = s.motorcycle_unit_id`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<RawRow[]>`
    WITH evidence AS (
      SELECT
        CASE
          WHEN direct.lead_id IS NOT NULL AND booked.lead_id IS NOT NULL
            AND direct.lead_id <> booked.lead_id THEN 'origen_desconocido'
          WHEN l.id IS NULL THEN 'no_atribuida'
          WHEN l.meta_leadgen_id IS NOT NULL AND l.meta_ad_id IS NOT NULL
            AND l.meta_campaign_id IS NOT NULL THEN 'determinista'
          WHEN l.utm_campaign IS NOT NULL OR l.marketing_campaign_id IS NOT NULL THEN 'estimada'
          ELSE 'origen_desconocido'
        END AS attribution,
        ${financeColumns}
      FROM sales s
      LEFT JOIN customer_files direct ON direct.id = s.customer_file_id AND direct.customer_id = s.customer_id
      LEFT JOIN reservations r ON r.id = s.reservation_id AND r.customer_id = s.customer_id
      LEFT JOIN customer_files booked ON booked.id = r.customer_file_id AND booked.customer_id = s.customer_id
      LEFT JOIN leads l ON l.id = COALESCE(direct.lead_id, booked.lead_id)
         AND l.customer_id = s.customer_id AND l.created_at <= s.sold_at
      ${financeJoins}
      WHERE s.status = 'COMPLETADA'
        AND s.sold_at >= ${range.from} AND s.sold_at < ${range.to}
        ${branchSql}
    )
    SELECT attribution, currency, count(*)::int AS sales,
           count(revenue)::int AS "knownRevenue", count(margin)::int AS "knownMargin",
           sum(revenue) AS revenue, sum(margin) AS margin
    FROM evidence
    GROUP BY attribution, currency
    ORDER BY attribution, currency
  `;
  return rows.map((row) => ({
    ...row,
    revenue: row.revenue?.toFixed(2) ?? null,
    margin: row.margin?.toFixed(2) ?? null,
  }));
}
