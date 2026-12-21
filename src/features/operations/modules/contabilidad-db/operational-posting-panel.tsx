"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { confirmMotorcycleAcquisitionCost, retryOperationalPosting } from "@/server/finance/automation/actions";

type Row = {
  key: string;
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
        {enabled && ["PREVIEW", "PENDING_POSTING"].includes(row.status) && <button className="rounded border px-2 py-1" disabled={pending} onClick={() => startTransition(async () => {
          const result = await retryOperationalPosting(row.key);
          setMessage(result.ok ? result.data.message ?? "Operación revisada." : result.error);
          router.refresh();
        })}>Reprocesar</button>}
      </div>
      {row.message && <p className="mt-1">{row.message}</p>}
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
