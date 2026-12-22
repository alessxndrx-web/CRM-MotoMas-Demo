"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { submitMotorcycleBilling } from "@/server/billing-requests/actions";
import type { getCustomerBilling } from "@/server/billing-requests/queries";
import { billingGifts, billingStatusLabels } from "@/server/billing-requests/shared";
import { companyLabel } from "@/server/inventory/shared";

type Billing = NonNullable<Awaited<ReturnType<typeof getCustomerBilling>>>;
const field = "mt-1 block w-full rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sb-text";

export function MotorcycleBillingForm({ data }: { data: Billing }) {
  const router = useRouter();
  const formId = useId();
  const [busy, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const unit = data.units.find((row) => row.id === selected);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setNotice("");
    startTransition(async () => {
      const result = await submitMotorcycleBilling(values);
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      form.reset();
      setSelected("");
      setNotice("Solicitud enviada a Caja.");
      router.refresh();
    });
  }

  return (
    <Card className="scroll-mt-5 space-y-4 p-5 sm:p-6" id="facturacion-moto">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><FilePlus2 aria-hidden className="size-5 text-sb-accent" /> Facturación de motocicleta</h2>
        <p className="mt-1 text-sm text-sb-text-muted">Selecciona el expediente y la unidad. Caja recibe la solicitud con el VIN y las regalías acordadas.</p>
      </div>
      {data.files.length && data.units.length ? (
        <form className="space-y-4" onSubmit={submit}>
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={formId + "-file"} className="text-sm font-medium">Expediente</label>
                <select id={formId + "-file"} name="fileId" required className={field}>
                  <option value="">Selecciona el expediente</option>
                  {data.files.map((file) => <option key={file.id} value={file.id}>{file.fileNumber}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={formId + "-unit"} className="text-sm font-medium">Moto y VIN</label>
                <select id={formId + "-unit"} name="unitId" required className={field} value={selected} onChange={(event) => setSelected(event.target.value)}>
                  <option value="">Selecciona una moto disponible</option>
                  {data.units.map((row) => <option key={row.id} value={row.id}>{row.chassisNumber} · {row.name} · {companyLabel(row.company)}</option>)}
                </select>
              </div>
            </div>
            {unit && <p className="rounded-lg bg-sb-surface-muted p-3 text-sm text-sb-text-secondary">
              Origen {companyLabel(unit.company)} · Inventario {companyLabel(unit.inventoryCompany)} · {unit.company === "GM_MOTOS" ? "Constancia provisional de GM Motos" : "Solicitud de factura MotoMas"}
            </p>}
            <div role="group" aria-label="Regalías" className="space-y-2">
              <p className="text-sm font-semibold">Regalías para el cliente</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {billingGifts.map((gift) => (
                  <label className="flex items-center gap-2 rounded-lg border border-sb-border bg-sb-surface p-3 text-sm has-checked:border-sb-accent" key={gift}>
                    <input type="checkbox" name="gifts" value={gift} /> {gift}
                  </label>
                ))}
              </div>
            </div>
            <label className="block text-sm font-medium">Indicaciones para Caja
              <textarea name="notes" maxLength={500} rows={2} className={field} placeholder="Detalla el descuento acordado o las condiciones de la entrega." />
            </label>
          </fieldset>
          <Button type="submit" disabled={busy}>Generar solicitud de facturación</Button>
        </form>
      ) : <p className="text-sm text-sb-text-muted">
        {data.files.length ? "No hay motos libres con empresa de origen identificada en la sucursal." : "Abre un expediente en la sucursal actual del cliente para solicitar facturación."}
      </p>}
      {notice && <p role="status" className="text-sm font-medium">{notice}</p>}
      {data.requests.length > 0 && (
        <ul aria-label="Solicitudes de facturación" className="divide-y divide-sb-border">
          {data.requests.map((request) => (
            <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <span>{request.unit.chassisNumber} · {companyLabel(request.company)}</span>
              <Badge tone={request.status === "ISSUED" ? "green" : "gray"}>{billingStatusLabels[request.status]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
