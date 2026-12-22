"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserSession } from "@/server/auth/context";
import { getPrisma } from "@/server/db/prisma";
import { extractIntake, readIntakeFields, whatsappIntakeEnabled, type IntakeFields } from "./model";
import { hasIntakeConflict, loadIntake, saveIntake } from "./service";

const unavailable = "La conversación necesita un vendedor activo y una línea autorizada.";
const conflict = "Ya hay un registro para este contacto. Revisa la coincidencia antes de continuar.";

export async function previewWhatsAppIntake(messageId: string, useModel = true) {
  const session = whatsappIntakeEnabled() ? await getCurrentUserSession() : null;
  if (!session || typeof messageId !== "string" || messageId.length > 100) return { ok: false as const, error: unavailable };
  const db = getPrisma();
  try {
    const source = await loadIntake(db, session, messageId);
    if (!source) return { ok: false as const, error: unavailable };
    if (!source.editable.length) return { ok: false as const, error: "La ficha ya tiene los datos que completa el asistente." };
    if (source.mode === "new" && await hasIntakeConflict(db, source.anchor.phone)) return { ok: false as const, error: conflict };
    let extracted: IntakeFields = {};
    if (useModel) {
      const messages = await db.whatsAppMessage.findMany({
        where: { ...source.thread, body: { not: null }, status: { not: "FALLIDO" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 16,
        select: { direction: true, body: true },
      });
      if (!messages.some((message) => message.direction === "ENTRANTE" && message.body?.trim())) {
        return { ok: false as const, error: "Aún no hay mensajes de texto del cliente para analizar." };
      }
      extracted = await extractIntake(messages.reverse());
      const refreshedSession = await getCurrentUserSession();
      const refreshed = refreshedSession && await loadIntake(db, refreshedSession, messageId);
      if (!refreshed || refreshed.version !== source.version) return { ok: false as const, error: "La conversación cambió. Vuelve a analizarla." };
    }
    return {
      ok: true as const,
      preview: {
        mode: source.mode, version: source.version, seller: source.owner.name, phone: source.anchor.phone,
        editable: source.editable,
        fields: Object.fromEntries(source.editable.map((key) => [key, extracted[key]])) as IntakeFields,
      },
    };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error && error.message === "INVALID_MODEL_CONFIG"
      ? "Configura un modelo local de Ollama para analizar la conversación."
      : "No se pudo obtener una propuesta del modelo local. Intenta de nuevo o registra los datos manualmente." };
  }
}

export async function confirmWhatsAppIntake(input: { messageId: string; version: string; kind: "lead" | "customer"; fields: IntakeFields }) {
  const session = whatsappIntakeEnabled() ? await getCurrentUserSession() : null;
  if (!session || !input || typeof input.messageId !== "string" || input.messageId.length > 100 ||
      typeof input.version !== "string" || input.version.length > 260 || !["lead", "customer"].includes(input.kind)) {
    return { ok: false as const, error: unavailable };
  }
  try {
    const fields = readIntakeFields(input.fields);
    const saved = await getPrisma().$transaction(
      (tx) => saveIntake(tx, session, { ...input, fields }),
      { isolationLevel: "Serializable" },
    );
    revalidatePath("/panel/clientes/atencion");
    revalidatePath("/panel/clientes");
    revalidatePath("/panel/leads");
    revalidatePath("/panel/expedientes");
    return { ok: true as const, href: saved.kind === "customer" ? `/panel/clientes/${saved.id}` : `/panel/leads?q=${encodeURIComponent(saved.leadCode ?? "")}` };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      CONTACT_CONFLICT: conflict,
      MISSING_NAME: "Completa el nombre antes de guardar.",
      EMPTY_INTAKE: "Completa al menos un campo de la ficha.",
      INVALID_FIELDS: "Revisa el formato del correo y la longitud de los campos.",
      STALE_INTAKE: "La conversación o su asignación cambió. Vuelve a analizarla.",
    };
    return { ok: false as const, error: messages[reason] ?? "No se guardaron cambios. Actualiza la conversación e intenta de nuevo." };
  }
}
