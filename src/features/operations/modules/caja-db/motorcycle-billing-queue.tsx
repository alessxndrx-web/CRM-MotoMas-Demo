"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import type { MotorcycleBillingStatus, MotorcycleCompany } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { resolveMotorcycleBilling } from "@/server/billing-requests/actions";
import { billingStatusLabels } from "@/server/billing-requests/shared";
import { prepareMotorcycleInvoice } from "@/server/caja/actions";
import { companyLabel } from "@/server/inventory/shared";

type QueueRow = {
  id: string;
  reference: string;
  company: MotorcycleCompany;
  status: MotorcycleBillingStatus;
  branch: { name: string; code: string };
  unit: { name: string; chassisNumber: string };
  file: { fileNumber: string; customer: { name: string } };
  gifts: string[];
  notes: string | null;
  cashDocument: { id: string; documentNumber: string } | null;
};
type Session = { id: string; branchCode: string | null; cashierName: string };
const field = "mt-1 block w-full rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sm text-sb-text";

export function MotorcycleBillingQueue({ requests, sessions, canOperate }: {
  requests: QueueRow[];
  sessions: Session[];
  canOperate: boolean;
}) {
  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">Solicitudes de facturación de motocicletas</h2>
        <p className="mt-1 text-sm text-sb-text-muted">La factura de MotoMas registra la baja al emitirse. GM Motos conserva su factura original pendiente con una constancia provisional.</p>
      </div>
      {requests.length ? requests.map((request) => (
        <RequestCard key={request.id} request={request} canOperate={canOperate} sessions={sessions.filter((session) => session.branchCode === request.branch.code)} />
      )) : <p className="rounded-lg bg-sb-surface-muted p-4 text-sm text-sb-text-muted">No hay solicitudes en tu alcance.</p>}
    </Card>
  );
}

function RequestCard({ request, sessions, canOperate }: { request: QueueRow; sessions: Session[]; canOperate: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, startTransition] = useTransition();

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await prepareMotorcycleInvoice({
        requestId: request.id,
        cashSessionId: String(form.get("cashSessionId") ?? ""),
        netPrice: String(form.get("netPrice") ?? ""),
        tax: String(form.get("tax") ?? ""),
        currency: String(form.get("currency") ?? ""),
      });
      if (!result.ok) return setMessage(result.error);
      router.push("/panel/caja/facturacion?documento=" + result.documentId + "#documento-facturacion");
      router.refresh();
    });
  }

  function resolve(operation: "provisional" | "cancel") {
    startTransition(async () => {
      const result = await resolveMotorcycleBilling(request.id, operation);
      if (!result.ok) return setMessage(result.error);
      setMessage(operation === "provisional" ? "Constancia disponible para imprimir." : "Solicitud cancelada.");
      router.refresh();
    });
  }

  return (
    <details className="rounded-xl border border-sb-border px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">
        {request.file.customer.name} · {request.unit.chassisNumber} · {companyLabel(request.company)}
        <span className="ml-2"><Badge tone={request.status === "ISSUED" ? "green" : "gray"}>{billingStatusLabels[request.status]}</Badge></span>
      </summary>
      <div className="mt-4 space-y-3 text-sm">
        <p>{request.unit.name} · {request.branch.name} · {request.file.fileNumber}</p>
        {request.gifts.length > 0 && <p className="font-medium">Regalías · {request.gifts.join(", ")}</p>}
        {request.notes && <p className="break-words text-sb-text-muted">{request.notes}</p>}
        {request.cashDocument && <Link className="font-semibold text-sb-accent underline" href={"/panel/caja/facturacion?documento=" + request.cashDocument.id + "#documento-facturacion"}>Abrir factura {request.cashDocument.documentNumber}</Link>}
        {request.status === "PROVISIONAL" && <Link className="font-semibold text-sb-accent underline" href={"/api/finance/crm-document/" + request.id + "?kind=gm-provisional&format=pdf"}>Descargar constancia provisional</Link>}
        {canOperate && request.status === "PENDING" && (
          <>
            {request.company === "MOTOMAS" ? sessions.length ? (
              <form className="space-y-3" onSubmit={prepare}>
                <fieldset disabled={busy} className="grid gap-3 md:grid-cols-4">
                  <label>Turno de Caja<select className={field} name="cashSessionId" required>{sessions.map((session) => <option key={session.id} value={session.id}>{session.cashierName}</option>)}</select></label>
                  <label>Precio neto antes de IVA<input type="number" min="0.01" max="9999999999.99" step="0.01" required className={field} name="netPrice" /></label>
                  <label>IVA<input type="number" min="0" max="9999999999.99" step="0.01" required className={field} name="tax" /></label>
                  <label>Moneda<select className={field} name="currency"><option value="NIO">C$ (NIO)</option><option value="USD">USD</option></select></label>
                </fieldset>
                <Button type="submit" disabled={busy}>Preparar factura</Button>
              </form>
            ) : <p className="text-sb-text-muted">Abre un turno de Caja en la sucursal de la solicitud para preparar la factura.</p> :
              <Button disabled={busy} onClick={() => resolve("provisional")}>Emitir constancia provisional</Button>}
            <Button className="block" variant="ghost" disabled={busy} onClick={() => resolve("cancel")}>Cancelar solicitud pendiente</Button>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
