import {
  LegacyOperationalPanelGate,
  LegacySectionDivider,
} from "@/features/operations/components/legacy-section-divider";
import { CajaDocumentsDbPanel } from "@/features/operations/modules/caja-db/caja-documents-db-panel";
import { CashierPanel } from "@/features/operations/modules/cashier/cashier-panel";
import { MotorcycleBillingQueue } from "@/features/operations/modules/caja-db/motorcycle-billing-queue";
import { listMotorcycleBillingQueue } from "@/server/billing-requests/queries";
import { loadCajaDocumentsSection } from "@/server/caja/sections";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams?: Promise<{ documento?: string | string[] }>;
};

export default async function CashierInvoicesPage({ searchParams }: PageProps) {
  const data = await loadCajaDocumentsSection("facturacion", searchParams);
  const scope = data.caja.scope;
  const requests = data.caja.enabled && scope.level !== "none" && process.env.ENABLE_MOTORCYCLE_BILLING_REQUESTS === "true"
    ? await listMotorcycleBillingQueue(scope.level === "global" ? null : scope.branchCode)
    : null;

  return (
    <section className="space-y-10">
      {requests && <MotorcycleBillingQueue requests={requests} sessions={data.sessions} canOperate={data.caja.canOperate} />}
      {data.caja.canAccess ? (
        <div id="documento-facturacion" className="scroll-mt-5">
        <CajaDocumentsDbPanel
          auditEvents={data.auditEvents}
          canOperate={data.caja.canOperate}
          detail={data.detail}
          documents={data.documents}
          enabled={data.caja.enabled}
          scopeLabel={data.caja.scopeLabel}
          section="facturacion"
          sessions={data.sessions}
          supervision={data.caja.supervision}
        />
        </div>
      ) : null}

      <LegacyOperationalPanelGate
        dbAvailable={data.caja.dbConfigured}
        fallbackAllowed={data.caja.canAccess}
      >
        {data.caja.enabled ? (
          <LegacySectionDivider
            businessLabel="Registros adicionales de facturación"
            technicalLabel="Facturación local · Temporal, pendiente de migración"
          />
        ) : null}
        <CashierPanel section="facturacion" />
      </LegacyOperationalPanelGate>
    </section>
  );
}
