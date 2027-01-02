import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { canViewLeadAttribution, canViewMarketing, getMarketingScopeForUser } from "@/server/auth/access";
import { requireAuth } from "@/server/auth/context";
import { GLOBAL_BRANCH_ID } from "@/server/auth/roles";
import { isDatabaseConfigured } from "@/server/db/prisma";
import { getMotorcycleAttribution } from "@/server/marketing/intelligence";
import { isMetaAdDatePresetValue, metaAdDatePresetLabels } from "@/server/meta-ads/shared";

export const dynamic = "force-dynamic";

const labels = {
  determinista: "Determinista",
  estimada: "Estimada",
  origen_desconocido: "Origen desconocido",
  no_atribuida: "Sin lead vinculado",
};

export default async function MarketingIntelligencePage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const session = await requireAuth();
  if (!canViewMarketing(session.roleEnum) || !canViewLeadAttribution(session.roleEnum)) notFound();
  const { periodo } = await searchParams;
  const preset = periodo && isMetaAdDatePresetValue(periodo) ? periodo : "ULTIMOS_30D";
  const branch = session.branchId === GLOBAL_BRANCH_ID ? null : session.branchId;
  const scope = getMarketingScopeForUser(session.roleEnum, branch);
  const includeFinance = session.roleEnum === "ADMIN" && scope.level === "global";
  const ready = isDatabaseConfigured();
  const rows = ready ? await getMotorcycleAttribution(scope, preset, includeFinance) : [];
  const money = (value: string | null, currency: string | null) =>
    value !== null && currency ? Number(value).toLocaleString("es-NI", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + currency : "—";

  return (
    <section className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "Marketing", href: "/panel/marketing" }, { label: "Inteligencia" }]}
        title="MotoMas Marketing Intelligence"
        description="Atribución de ventas de motocicletas a partir de expedientes, reservas y datos de origen del CRM."
      />
      <nav className="flex flex-wrap gap-3" aria-label="Herramientas de marketing">
        <Link className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium" href="/panel/marketing">Campañas y Meta Ads</Link>
        {scope.level === "global" ? (
          <>
            <Link className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium" href="/panel/marketing/vision">Visión comercial</Link>
            <Link className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium" href="/panel/marketing/conversaciones">Supervisión de WhatsApp</Link>
          </>
        ) : null}
      </nav>
      <Card className="space-y-4 p-5">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="grid gap-2">
            <span className="text-sm font-medium">Periodo de venta</span>
            <select name="periodo" defaultValue={preset} className="rounded-md border border-slate-300 bg-sb-surface p-2 text-sm">
              {Object.entries(metaAdDatePresetLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <Button type="submit">Aplicar</Button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b">
              <tr>
                <th scope="col" className="p-2">Atribución</th>
                <th scope="col" className="p-2">Ventas</th>
                {includeFinance ? (
                  <>
                    <th scope="col" className="p-2">Ingresos sin impuestos</th>
                    <th scope="col" className="p-2">Margen bruto registrado</th>
                    <th scope="col" className="p-2">Ventas con margen calculable</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.attribution + ":" + row.currency} className="border-b">
                  <td className="p-2">{labels[row.attribution]}</td>
                  <td className="p-2 tabular-nums">{row.sales}</td>
                  {includeFinance ? (
                    <>
                      <td className="p-2 tabular-nums">{money(row.revenue, row.currency)} ({row.knownRevenue}/{row.sales})</td>
                      <td className="p-2 tabular-nums">{money(row.margin, row.currency)}</td>
                      <td className="p-2 tabular-nums">{row.knownMargin}/{row.sales}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? (
            <p className="p-2 text-sm text-slate-600">{ready ? "Sin ventas completadas para el periodo y alcance." : "El CRM no tiene una base de datos configurada en este entorno."}</p>
          ) : null}
        </div>
        <p className="text-sm text-slate-600">La atribución determinista exige un lead de Meta con anuncio y campaña identificados. Las referencias UTM y los vínculos manuales se muestran como estimaciones.</p>
        {includeFinance ? (
          <p className="text-sm text-slate-600">El margen bruto utiliza el costo de adquisición registrado en la misma moneda. La inversión, el ROAS y el ROI requieren gasto conciliado por campaña y periodo.</p>
        ) : null}
      </Card>
    </section>
  );
}
