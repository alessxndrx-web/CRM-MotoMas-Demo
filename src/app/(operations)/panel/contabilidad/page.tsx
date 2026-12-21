import { AccountingPanel } from "@/features/operations/modules/accounting/accounting-panel";
import Link from "next/link";
import { LegacySectionDivider } from "@/features/operations/components/legacy-section-divider";
import { ContabilidadDashboardDbPanel } from "@/features/operations/modules/contabilidad-db/contabilidad-dashboard-db-panel";
import { getContabilidadPageContext } from "@/server/contabilidad/context";
import { getContabilidadDashboardSummary } from "@/server/contabilidad/queries";
import { crmSnapshot } from "@/server/finance/crm/treasury";
import { CrmFinanceWorkspace } from "@/features/operations/modules/contabilidad-db/crm-finance-workspace";
import { getPrisma } from "@/server/db/prisma";

export const dynamic = "force-dynamic";

export default async function AccountingPage() {
  const ctb = await getContabilidadPageContext();
  if (ctb.enabled && ctb.canViewLedger) {
    const result = await crmSnapshot();
    if (!result.ok) return <p role="alert">{result.error}</p>;
    const pending = await getPrisma().operationalPosting.count({ where: { status: "PENDING_POSTING" } });
    return <div className="space-y-4">
      {pending > 0 && <Link className="inline-block rounded border px-3 py-2 underline" href="/panel/contabilidad/gestion/aprobaciones">
        Operaciones pendientes de contabilización ({pending})
      </Link>}
      <CrmFinanceWorkspace data={result.data} section="resumen" />
    </div>;
  }
  const summary = ctb.canAccess
    ? await getContabilidadDashboardSummary(ctb.scope, ctb.canViewCosts)
    : null;

  return (
    <section className="space-y-10">
      {summary ? (
        <ContabilidadDashboardDbPanel
          canViewCosts={ctb.canViewCosts}
          enabled={ctb.enabled}
          scopeLabel={ctb.scopeLabel}
          summary={summary}
          supervision={ctb.supervision}
        />
      ) : null}

      {ctb.enabled ? (
        <LegacySectionDivider
          businessLabel="Registros adicionales de contabilidad"
          technicalLabel="Contabilidad local · Temporal, pendiente de migración"
        />
      ) : null}
      <AccountingPanel
        dbAvailable={ctb.dbConfigured}
        fallbackAllowed={ctb.canAccess}
        section="dashboard"
      />
    </section>
  );
}
