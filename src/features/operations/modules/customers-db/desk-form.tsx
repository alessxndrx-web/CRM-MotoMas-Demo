"use client";

import { FolderPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createExpedienteAction } from "@/server/crm/actions";
import { saveDesk } from "@/server/crm/desk";
import { sendWhatsAppMessage, sendWhatsAppTemplateMessage } from "@/server/whatsapp/actions";

export function DeskForm({ id, version, kind, label, children, chat, fieldsClassName }: {
  id: string;
  version: string;
  kind: string;
  label: string;
  children?: ReactNode;
  chat?: { phone: string; version: number; line: string };
  fieldsClassName?: string;
}) {
  const [notice, setNotice] = useState("");
  const [busy, startTransition] = useTransition();
  const router = useRouter();

  return (
    <form className="grid gap-2 py-2" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      data.set("version", version);
      setNotice("");
      startTransition(async () => {
        try {
          if (chat) {
            const input = { ...chat, customerId: id };
            const templateName = String(data.get("template") || "");
            const result = templateName
              ? await sendWhatsAppTemplateMessage({ ...input, templateName })
              : await sendWhatsAppMessage({ ...input, body: String(data.get("body") || "") });
            if (!result.ok) { setNotice(result.error); router.refresh(); return; }
          } else {
            const error = await saveDesk(id, kind, data);
            if (error) { setNotice(error); return; }
          }
          if (chat || kind === "task" || kind === "review") form.reset();
          setNotice(chat ? "Envío aceptado" : "Guardado");
          router.refresh();
        } catch {
          setNotice("Confirma el resultado antes de volver a intentar.");
        }
      });
    }}>
      <fieldset disabled={busy} className={cn(
        "grid min-w-0 gap-3 [&_label]:grid [&_label]:content-start [&_label]:gap-1",
        "[&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:min-w-0 [&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:w-full",
        "[&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:rounded-lg [&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:border [&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:border-sb-field [&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:bg-sb-surface [&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:px-3 [&_input:not([type=hidden]):not([type=radio]):not([type=checkbox])]:py-2",
        "[&_select]:min-w-0 [&_select]:rounded-lg [&_select]:border [&_select]:border-sb-field [&_select]:bg-sb-surface [&_select]:p-2 [&_textarea]:min-w-0 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:border-sb-field [&_textarea]:bg-sb-surface [&_textarea]:p-2",
        fieldsClassName,
      )}>{children}</fieldset>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="submit" disabled={busy}>{busy ? "Guardando…" : label}</Button>
        <span role="status" className="text-sm text-sb-text-secondary">{notice}</span>
      </div>
    </form>
  );
}

export function NewCustomerFileButton({ customerId, branchCode, motorcycleInterest }: {
  customerId: string;
  branchCode: string;
  motorcycleInterest: string | null;
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy} onClick={() => {
        setError("");
        startTransition(async () => {
          try {
            const result = await createExpedienteAction({ customerId, branchCode, motoInteres: motorcycleInterest });
            if (result.ok) router.push(`/panel/expedientes?expediente=${result.expedienteId}`);
            else setError(result.error);
          } catch {
            setError("Actualiza la ficha para confirmar si se creó el expediente.");
          }
        });
      }}>
        <FolderPlus aria-hidden className="size-4" /> {busy ? "Creando…" : "Crear expediente"}
      </Button>
      {error && <p role="status" className="text-sm text-sb-text-secondary">{error}</p>}
    </div>
  );
}
