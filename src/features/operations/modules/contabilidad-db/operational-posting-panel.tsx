"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  confirmMotorcycleAcquisitionCost, recoverPosReturnByNumber, regularizeMotorcycleFinance,
  retryOperationalPosting, reverseMotorcycleDeliveryAction,
} from "@/server/finance/automation/actions";

type Row = {
  key: string;
  sourceType: string;
  sourceId: string;
  status: string;
  message: string | null;
  branch: string;
  reference: string;
  journalNumber: string | null;
  journalId: string | null;
  receivableId: string | null;
  invoiceId: string | null;
  total: string | null;
  currency: string | null;
  exchangeRate: string | null;
  lines: { accountCode: string; debit: number; credit: number }[];
};

const statusLabels: Record<string, string> = {
  PREVIEW: "Vista previa", PENDING_POSTING: "Pendiente", POSTED: "Contabilizada",
  LINKED_POSTING: "Asiento vinculado", NO_MOVEMENT: "Sin asiento",
  REVERSED: "Revertida",
};

export function OperationalPostingPanel({ rows, enabled, costForm }: { rows: Row[]; enabled: boolean; costForm: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  if (costForm) return <section className="rounded-xl border border-sb-border p-4">
    <h2 className="font-semibold">Costo de adquisición por VIN</h2>
    <form className="mt-3 flex flex-wrap items-end gap-3" action={(form) => startTransition(async () => {
      const result = await confirmMotorcycleAcquisitionCost(form);
      setMessage(result.ok ? `Costo confirmado para ${result.data.vin}.` : result.error);
    })}>
      <label className="grid text-sm">VIN / chasis<input className="rounded border p-2" name="vin" required /></label>
      <label className="grid text-sm">Costo<input className="rounded border p-2" name="cost" type="number" step="0.01" min="0.01" required /></label>
      <label className="grid text-sm">Moneda<select className="rounded border p-2" name="currency"><option>NIO</option><option>USD</option></select></label>
      <label className="grid text-sm">Evidencia<input className="rounded border p-2" name="evidence" required /></label>
      <button className="rounded border px-4 py-2" disabled={pending}>Confirmar costo</button>
    </form>
    <details className="mt-4">
      <summary>Regularizar venta de moto</summary>
      <form className="mt-2 grid gap-2 sm:grid-cols-3" action={(form) => startTransition(async () => {
        const result = await regularizeMotorcycleFinance(form);
        setMessage(result.ok ? result.data.message ?? "Condiciones regularizadas. Revisa el asiento en Aprobaciones." : result.error);
      })}>
        <label>Número de venta<input className="block rounded border p-2" name="saleNumber" required /></label>
        <label>Importe antes de IVA<input className="block rounded border p-2" name="subtotal" inputMode="decimal" /></label>
        <label>Moneda<select className="block rounded border p-2" name="currency"><option>NIO</option><option>USD</option></select></label>
        <label>Código de IVA<input className="block rounded border p-2" name="taxCode" /></label>
        <label>Motivo de exención<input className="block rounded border p-2" name="taxExemptionReason" /></label>
        <label>Identificación fiscal de la financiera<input className="block rounded border p-2" name="payerTaxId" /></label>
        <label>Vencimiento del crédito<input className="block rounded border p-2" type="date" name="dueDate" /></label>
        <label>Tasa histórica, si falta<input className="block rounded border p-2" inputMode="decimal" name="rate" /></label>
        <label>Respaldo de la regularización<input className="block rounded border p-2" name="evidence" maxLength={500} required /></label>
        <button className="rounded border p-2" disabled={pending}>Guardar y preparar vista previa</button>
      </form>
    </details>
    <form className="mt-4 flex flex-wrap items-end gap-3" action={(form) => startTransition(async () => {
      const result = await recoverPosReturnByNumber(form);
      setMessage(result.ok ? result.data.message ?? "Devolución revisada." : result.error);
    })}>
      <label className="grid text-sm">Número de devolución POS<input className="rounded border p-2" name="returnNumber" required /></label>
      <button className="rounded border p-2" disabled={pending}>Recuperar devolución histórica</button>
    </form>
    <p aria-live="polite" className="mt-2 text-sm">{message}</p>
  </section>;

  return <section className="space-y-3 rounded-xl border border-sb-border p-4">
    <h2 className="font-semibold">Contabilizaciones de ventas y mostrador</h2>
    {rows.map((row) => <article id={`operation-${row.key}`} className="rounded border p-3 text-sm" key={row.key}>
      <div className="flex flex-wrap items-center gap-3">
        <strong>{row.reference}</strong><span>{row.branch}</span><span>{statusLabels[row.status] ?? row.status}</span>
        {row.total && <span>{row.total} {row.currency} funcionales · Cambio {row.exchangeRate}</span>}
        {row.journalId && <a className="underline" href={`/api/finance/crm-document/${row.journalId}?kind=journal`} target="_blank" rel="noreferrer">Asiento {row.journalNumber}</a>}
        {row.invoiceId && <a className="underline" target="_blank" rel="noreferrer" href={`/api/finance/crm-document/${row.invoiceId}?kind=invoice&format=pdf`}>Factura interna</a>}
        {row.receivableId && <a className="underline" href={`/panel/contabilidad/gestion/cobros#receivable-${row.receivableId}`}>Cuenta por cobrar</a>}
        {(enabled || ["POS_RETURN", "POS_SHIFT_CLOSE", "POS_PURCHASE_RETURN", "MOTO_SALE", "MOTO_SALE_COST"].includes(row.sourceType)) &&
          ["PREVIEW", "PENDING_POSTING"].includes(row.status) && <button className="rounded border px-2 py-1" disabled={pending} onClick={() => startTransition(async () => {
          const result = await retryOperationalPosting(row.key);
          setMessage(result.ok ? result.data.message ?? "Operación revisada." : result.error);
          router.refresh();
        })}>Reprocesar</button>}
      </div>
      {row.message && <p className="mt-1">{row.message}</p>}
      {row.sourceType === "MOTO_SALE" && row.status === "POSTED" && row.invoiceId && <details className="mt-2">
        <summary>Revertir entrega y factura</summary>
        <form className="mt-2 flex flex-wrap items-end gap-3" action={(form) => startTransition(async () => {
          const result = await reverseMotorcycleDeliveryAction(form);
          setMessage(result.ok ? "Entrega y factura revertidas." : result.error);
          if (result.ok) router.refresh();
        })}>
          <input type="hidden" name="saleId" value={row.sourceId} />
          <label className="grid">Motivo<input className="rounded border p-2" name="reason" maxLength={500} required /></label>
          <label><input name="physicalReturn" type="checkbox" required /> La unidad regresó a la sucursal</label>
          <button className="rounded border p-2" disabled={pending}>Confirmar reversión</button>
        </form>
      </details>}
      {row.lines.length > 0 && <details className="mt-1"><summary>Detalle del asiento</summary>
        <table className="mt-2 w-full"><thead><tr><th scope="col">Cuenta</th><th scope="col">Debe</th><th scope="col">Haber</th></tr></thead>
          <tbody>{row.lines.map((line, index) => <tr key={`${line.accountCode}-${index}`} className="text-center tabular-nums"><td>{line.accountCode}</td><td>{line.debit.toFixed(2)}</td><td>{line.credit.toFixed(2)}</td></tr>)}</tbody>
        </table>
      </details>}
    </article>)}
    {!rows.length && <p className="text-sm">No hay operaciones financieras registradas.</p>}
    <p aria-live="polite" className="text-sm">{message}</p>
  </section>;
}
