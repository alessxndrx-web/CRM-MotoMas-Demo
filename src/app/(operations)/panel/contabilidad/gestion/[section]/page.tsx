import { notFound } from "next/navigation";
import { crmFinanceSections, type CrmFinanceSection } from "@/server/finance/crm/shared";
import { crmSnapshot } from "@/server/finance/crm/treasury";
import { CrmFinanceWorkspace } from "@/features/operations/modules/contabilidad-db/crm-finance-workspace";
import { OperationalPostingPanel } from "@/features/operations/modules/contabilidad-db/operational-posting-panel";
import { getPrisma } from "@/server/db/prisma";
import { autoPostingMode } from "@/server/finance/automation/mode";
import type { PostingJournalDraft } from "@/server/finance/posting/shared";

export const dynamic = "force-dynamic";
export default async function CrmFinancePage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!Object.hasOwn(crmFinanceSections, section)) notFound();
  const result = await crmSnapshot();
  if (!result.ok) return <p role="alert">{result.error}</p>;
  const enabled = autoPostingMode() !== "off";
  const entries = section === "aprobaciones" ? await getPrisma().operationalPosting.findMany({
    orderBy: { updatedAt: "desc" }, take: 100,
    include: { branch: { select: { name: true } }, postingRecord: { include: { journalEntry: {
      select: { id: true, entryNumber: true, accountingDocumentId: true, accountingDocument: { select: {
        documentNumber: true, receivableDocument: { select: { id: true } },
      } } },
    } } } },
  }) : [];
  const scopedDb = getPrisma();
  const [motorcycles, posSales, posReturns] = entries.length ? await Promise.all([
    scopedDb.sale.findMany({ where: { id: { in: entries.filter((entry) => entry.sourceType === "MOTO_SALE").map(({ sourceId }) => sourceId) } }, select: { id: true, saleNumber: true } }),
    scopedDb.posSale.findMany({ where: { id: { in: entries.filter((entry) => entry.sourceType === "POS_SALE").map(({ sourceId }) => sourceId) } }, select: { id: true, saleNumber: true } }),
    scopedDb.posSaleReturn.findMany({ where: { id: { in: entries.filter((entry) => entry.sourceType === "POS_RETURN").map(({ sourceId }) => sourceId) } }, select: { id: true, returnNumber: true } }),
  ]) : [[], [], []];
  const refs = new Map([...motorcycles, ...posSales].map(({ id, saleNumber }) => [id, saleNumber]));
  posReturns.forEach(({ id, returnNumber }) => refs.set(id, returnNumber));
  const rows = entries.map((entry) => ({
    key: entry.key, status: entry.status, message: entry.message, branch: entry.branch.name,
    reference: refs.get(entry.sourceId) ?? (entry.sourceType === "POS_RECEIPT" ? "Recepción POS" : "Cierre POS"),
    total: entry.functionalTotal?.toFixed(2) ?? null, currency: entry.functionalCurrency,
    exchangeRate: entry.exchangeRate?.toFixed(6) ?? null, invoiceId: entry.postingRecord?.journalEntry.accountingDocumentId ?? null,
    journalNumber: entry.postingRecord?.journalEntry.entryNumber ?? null,
    journalId: entry.postingRecord?.journalEntry.id ?? null,
    receivableId: entry.postingRecord?.journalEntry.accountingDocument?.receivableDocument?.id ?? null,
    lines: (entry.draft as PostingJournalDraft | null)?.lines ?? [],
  }));
  return <div className="space-y-4">
    <CrmFinanceWorkspace data={result.data} section={section as CrmFinanceSection} />
    {section === "aprobaciones" && (enabled || rows.length > 0) && <OperationalPostingPanel rows={rows} enabled={enabled} costForm={false} />}
    {section === "configuracion" && enabled && <OperationalPostingPanel rows={[]} enabled={enabled} costForm />}
  </div>;
}
