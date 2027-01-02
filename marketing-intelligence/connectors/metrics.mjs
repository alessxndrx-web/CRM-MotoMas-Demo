/** Entradas monetarias en unidades menores, con una moneda y periodo conciliados. */
export function performanceMetrics({ spend, leads, qualified, cohortSales, attributedSales, netRevenue, margin, conversations }) {
  const amount = (value) => Number.isSafeInteger(value)
  const count = (value) => amount(value) && value >= 0
  const ratio = (a, b) => amount(a) && count(b) && b > 0 ? a / b : null
  const investment = count(spend) ? spend : null
  const contribution = amount(margin) && investment !== null ? margin - investment : null
  return {
    costPerLead: count(leads) ? ratio(investment, leads) : null,
    costPerQualifiedLead: count(qualified) ? ratio(investment, qualified) : null,
    costPerSale: count(attributedSales) ? ratio(investment, attributedSales) : null,
    costPerConversation: count(conversations) ? ratio(investment, conversations) : null,
    conversionRate: count(cohortSales) && count(leads) && cohortSales <= leads ? ratio(cohortSales, leads) : null,
    roas: ratio(netRevenue, investment),
    marginRoi: ratio(contribution, investment),
    contribution,
  }
}
