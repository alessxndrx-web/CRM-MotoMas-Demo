import { notFound } from "next/navigation";
import Link from "next/link";
import { crmFinanceSections, type CrmFinanceSection } from "@/server/finance/crm/shared";
import { crmSnapshot } from "@/server/finance/crm/treasury";
import { CrmFinanceWorkspace } from "@/features/operations/modules/contabilidad-db/crm-finance-workspace";
import { OperationalPostingPanel } from "@/features/operations/modules/contabilidad-db/operational-posting-panel";
import { getPrisma } from "@/server/db/prisma";
import { autoPostingMode } from "@/server/finance/automation/mode";
import type { PostingJournalDraft } from "@/server/finance/posting/shared";

export const dynamic = "force-dynamic";
export default async function CrmFinancePage({ params, searchParams }: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ historial?: string; pagina?: string }>;
}) {
  const { section } = await params;
  if (!Object.hasOwn(crmFinanceSections, section)) notFound();
  const result = await crmSnapshot();
  if (!result.ok) return <p role="alert">{result.error}</p>;
  const enabled = autoPostingMode() !== "off";
  const { historial, pagina } = await searchParams;
  const history = historial === "1";
  const page = pagina && /^\d{1,5}$/.test(pagina) ? Math.max(1, Number(pagina)) : 1;
  const pageSize = 40;
  const scopedDb = getPrisma();
  const pendingFilter = { status: { in: ["PREVIEW", "PENDING_POSTING"] } };
  const [entriesWithNext, pendingCount] = section === "aprobaciones" ? await Promise.all([
    scopedDb.operationalPosting.findMany({
    where: history ? undefined : pendingFilter,
    orderBy: history ? [{ updatedAt: "desc" }, { key: "asc" }] : [{ createdAt: "asc" }, { key: "asc" }],
    take: pageSize + 1, skip: (page - 1) * pageSize,
    include: { branch: { select: { name: true } }, postingRecord: { include: { journalEntry: {
      select: { id: true, entryNumber: true, accountingDocumentId: true, accountingDocument: { select: {
        documentNumber: true, receivableDocument: { select: { id: true } },
      } } },
    } } } },
    }),
    scopedDb.operationalPosting.count({ where: pendingFilter }),
  ]) : [[], 0];
  const entries = entriesWithNext.slice(0, pageSize);
  const [motorcycles, posSales, posReturns] = entries.length ? await Promise.all([
    scopedDb.sale.findMany({ where: { id: { in: entries.filter((entry) => entry.sourceType.startsWith("MOTO_SALE")).map(({ sourceId }) => sourceId) } }, select: { id: true, saleNumber: true } }),
    scopedDb.posSale.findMany({ where: { id: { in: entries.filter((entry) => entry.sourceType === "POS_SALE").map(({ sourceId }) => sourceId) } }, select: { id: true, saleNumber: true } }),
    scopedDb.posSaleReturn.findMany({ where: { id: { in: entries.filter((entry) => entry.sourceType === "POS_RETURN").map(({ sourceId }) => sourceId) } }, select: { id: true, returnNumber: true } }),
  ]) : [[], [], []];
  const refs = new Map([...motorcycles, ...posSales].map(({ id, saleNumber }) => [id, saleNumber]));
  posReturns.forEach(({ id, returnNumber }) => refs.set(id, returnNumber));
  const rows = entries.map((entry) => ({
    key: entry.key, status: entry.status, message: entry.message, branch: entry.branch.name,
    sourceType: entry.sourceType, sourceId: entry.sourceId,
    reference: refs.get(entry.sourceId) ?? (entry.sourceType === "POS_RECEIPT" ? "Recepción POS"
      : entry.sourceType === "POS_PURCHASE_RETURN" ? "Devolución a proveedor" : "Cierre POS"),
    total: entry.functionalTotal?.toFixed(2) ?? null, currency: entry.functionalCurrency,
    exchangeRate: entry.exchangeRate?.toFixed(6) ?? null, invoiceId: entry.postingRecord?.journalEntry.accountingDocumentId ?? null,
    journalNumber: entry.postingRecord?.journalEntry.entryNumber ?? null,
    journalId: entry.postingRecord?.journalEntry.id ?? null,
    receivableId: entry.postingRecord?.journalEntry.accountingDocument?.receivableDocument?.id ?? null,
    lines: (entry.draft as PostingJournalDraft | null)?.lines ?? [],
  }));
  return <div className="space-y-4">
    <CrmFinanceWorkspace data={result.data} section={section as CrmFinanceSection} />
    {section === "aprobaciones" && <div className="space-y-3">
      <nav aria-label="Operaciones contables" className="flex flex-wrap gap-4 text-sm">
        <Link className="underline" href="?pagina=1">Pendientes y vistas previas ({pendingCount})</Link>
        <Link className="underline" href="?historial=1">Historial completo</Link>
        {page > 1 && <Link className="underline" href={`?historial=${history ? 1 : 0}&pagina=${page - 1}`}>Página anterior</Link>}
        {entriesWithNext.length > pageSize && <Link className="underline" href={`?historial=${history ? 1 : 0}&pagina=${page + 1}`}>Página siguiente</Link>}
      </nav>
      <OperationalPostingPanel rows={rows} enabled={enabled} costForm={false} />
    </div>}
    {section === "configuracion" && <OperationalPostingPanel rows={[]} enabled={enabled} costForm />}
  </div>;
}
