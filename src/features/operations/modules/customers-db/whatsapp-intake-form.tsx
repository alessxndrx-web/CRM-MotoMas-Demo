"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { confirmWhatsAppIntake, previewWhatsAppIntake } from "@/server/crm/whatsapp-intake/actions";
import type { IntakeField, IntakeFields } from "@/server/crm/whatsapp-intake/model";

type Preview = Extract<Awaited<ReturnType<typeof previewWhatsAppIntake>>, { ok: true }>["preview"];
const labels: Record<IntakeField, { label: string; max: number }> = {
  name: { label: "Nombre completo", max: 160 },
  email: { label: "Correo", max: 254 },
  interest: { label: "Motocicleta de interés", max: 180 },
  address: { label: "Dirección", max: 350 },
  notes: { label: "Observaciones comerciales", max: 500 },
};
const control = "sb-focus w-full rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sb-text";

export function WhatsAppIntakeForm({ messageId }: { messageId: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function prepare(useModel: boolean) {
    setMessage("");
    startTransition(async () => {
      try {
        const result = await previewWhatsAppIntake(messageId, useModel);
        if (result.ok) setPreview(result.preview);
        else setMessage(result.error);
      } catch {
        setMessage("No se pudo abrir la captura. Intenta de nuevo.");
      }
    });
  }

  return <div className="space-y-3">
    {!preview && <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => prepare(true)}>
        <Sparkles aria-hidden className="size-4" />{pending ? "Preparando…" : "Rellenar con IA local"}
      </Button>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => prepare(false)}>Completar manualmente</Button>
    </div>}
    {preview && <form className="space-y-4 rounded-xl border border-sb-border bg-sb-surface-muted p-4" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const fields: IntakeFields = Object.fromEntries(preview.editable.map((key) => [key, String(data.get(key) ?? "")]));
      setMessage("");
      startTransition(async () => {
        try {
          const result = await confirmWhatsAppIntake({
            messageId, version: preview.version,
            kind: preview.mode === "customer" || data.get("kind") === "customer" ? "customer" : "lead",
            fields,
          });
          if (!result.ok) { setMessage(result.error); return; }
          setPreview(null);
          setMessage("Datos guardados.");
          if (preview.mode === "new") router.push(result.href);
          router.refresh();
        } catch {
          setMessage("Actualiza la ficha y confirma el resultado antes de volver a guardar.");
        }
      });
    }}>
      <div>
        <p className="font-semibold">Propuesta de la conversación</p>
        <p className="mt-1 text-sm text-sb-text-muted">Vendedor responsable <strong className="text-sb-text">{preview.seller}</strong> · {preview.phone}</p>
      </div>
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        {preview.mode === "new" && <label className="grid gap-1 text-sm font-medium">
          Registrar como
          <select name="kind" className={control}><option value="lead">Lead</option><option value="customer">Cliente</option></select>
        </label>}
        {preview.editable.map((key) => <label className={`grid gap-1 text-sm font-medium ${key === "notes" ? "sm:col-span-2" : ""}`} key={key}>
          {labels[key].label}
          {key === "notes"
            ? <textarea name={key} maxLength={labels[key].max} defaultValue={preview.fields[key]} rows={3} className={control} />
            : <input name={key} type={key === "email" ? "email" : "text"} required={key === "name"} maxLength={labels[key].max} defaultValue={preview.fields[key]} className={control} />}
        </label>)}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Guardando…" : "Confirmar datos"}</Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => { setPreview(null); setMessage(""); }}>Cancelar</Button>
      </div>
    </form>}
    {message && <p role="status" className="text-sm text-sb-text-secondary">{message}</p>}
  </div>;
}
