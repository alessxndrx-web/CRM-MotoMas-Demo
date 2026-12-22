"use server";

import { revalidatePath } from "next/cache";

import { getPrisma } from "@/server/db/prisma";
import { customerScopeFilter } from "@/server/crm/queries";
import { branchLines, activeLines } from "@/server/whatsapp/lines";
import { phoneMatchKeys } from "@/server/crm/shared";
import { resolveOwnerByPhone } from "@/server/whatsapp/service";
import { checkWhatsAppCredentials } from "@/server/whatsapp/client";
import { getCrmScopeForUser } from "@/server/auth/access";
import { canOperateCrm } from "@/server/auth/access";
import { requireAuth } from "@/server/auth/context";
import { isDatabaseConfigured } from "@/server/db/prisma";
import {
  sendFreeTextMessage,
  sendTemplateMessage,
} from "@/server/whatsapp/service";
import type { WhatsAppSendResult } from "@/server/whatsapp/shared";

/**
 * Envíos de WhatsApp desde el panel. Server Actions, como todo lo que no sea la
 * entrega HTTP de Meta — la ruta del webhook sigue siendo la única excepción y
 * sólo porque Meta llama desde fuera.
 *
 * El rol se vuelve a comprobar aquí con `canOperateCrm` (Admin, Gerente y
 * Vendedor), la misma puerta que ya gobierna leads y expedientes: escribirle a
 * un cliente es operar el CRM, no una capacidad nueva. Cajero y Contador no
 * pasan.
 *
 * La ventana de 24 h se comprueba **en el servidor**, dentro del servicio. La
 * pantalla también la calcula, pero eso es comodidad: la barrera está aquí.
 */

const DB_REQUIRED =
  "Esta acción requiere una base de datos configurada (DATABASE_URL).";
const NO_PERMISSION = "No tienes permiso para escribir por WhatsApp.";

async function reserve(
  session: Awaited<ReturnType<typeof requireAuth>>,
  input: {
    phone: string;
    customerId?: string;
    version?: number;
    line?: string;
  },
) {
  const owner = await resolveOwnerByPhone(input.phone);
  if (owner.ambiguous) return false;
  const line = input.line ?? process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!owner.customerId) {
    if (
      input.customerId ||
      session.roleEnum !== "ADMIN" ||
      input.line ||
      (!owner.leadId && (!line || !await getPrisma().whatsAppMessage.count({where:{phone:{in:phoneMatchKeys(input.phone)},businessNumberId:line,direction:"ENTRANTE",customerId:null,leadId:null}})))
    )
      return false;
    return (
      !line || !!(await activeLines()).find((l) => l.id === line && !l.branchId)
    );
  }
  if (
    !line ||
    owner.customerId !== input.customerId ||
    !Number.isSafeInteger(input.version) ||
    checkWhatsAppCredentials(line)
  )
    return false;
  const scope = await customerScopeFilter(
    getCrmScopeForUser(session.roleEnum, session.branchId, session.uid),
  );
  if (!scope) return false;
  const id = owner.customerId;
  return getPrisma().$transaction(async (tx) => {
    const c = await tx.customer.findFirst({
      where: {
        id,
        AND: [scope],
        phoneNormalized: { in: phoneMatchKeys(input.phone) },
      },
      select: { branchId: true, updatedAt: true },
    });
    if (!c || !(await branchLines(c.branchId, tx)).some((l) => l.id === line))
      return false;
    const claimed = await tx.customer.updateMany({
      where: {
        id,
        updatedAt: c.updatedAt,
        archivedAt: null,
        deskClosed: false,
        deskVersion: input.version,
        deskOwnerId: session.uid,
      },
      data: { deskVersion: { increment: 1 } },
    });
    if (claimed.count)
      await tx.userAuditLog.create({
        data: {
          targetType: "Customer",
          targetId: id,
          actorUserId: session.uid,
          action: "WHATSAPP_SEND_REQUESTED",
          description: line,
        },
      });
    return claimed.count === 1;
  });
}
export async function sendWhatsAppMessage(input: {
  phone: string;
  customerId?: string;
  version?: number;
  line?: string;
  body: string;
}): Promise<WhatsAppSendResult> {
  if (!isDatabaseConfigured()) {
    return { ok: false, code: "rechazado-por-meta", error: DB_REQUIRED };
  }

  const session = await requireAuth();
  if (!canOperateCrm(session.roleEnum)) {
    return { ok: false, code: "rechazado-por-meta", error: NO_PERMISSION };
  }

  if (!(await reserve(session, input)))
    return {
      ok: false,
      code: "rechazado-por-meta",
      error: "Revisa el responsable, la versión y la conexión.",
    };
  const result = await sendFreeTextMessage({
    phone: input.phone,
    body: input.body,
    line: input.line,
    customerId: input.customerId,
    senderId: session.uid,
  });
  if (result.ok) {
    revalidatePath("/panel/leads");
    revalidatePath("/panel/clientes");
  }
  return result;
}

/**
 * Envío de plantilla aprobada: el único camino permitido fuera de la ventana de
 * 24 h. `templateName` tiene que estar en `WHATSAPP_APPROVED_TEMPLATES`; un
 * nombre que no esté ahí se rechaza sin llamar a Meta, en vez de intentarlo con
 * un nombre adivinado.
 */
export async function sendWhatsAppTemplateMessage(input: {
  phone: string;
  customerId?: string;
  version?: number;
  line?: string;
  templateName: string;
}): Promise<WhatsAppSendResult> {
  if (!isDatabaseConfigured()) {
    return { ok: false, code: "rechazado-por-meta", error: DB_REQUIRED };
  }

  const session = await requireAuth();
  if (!canOperateCrm(session.roleEnum)) {
    return { ok: false, code: "rechazado-por-meta", error: NO_PERMISSION };
  }

  if (!(await reserve(session, input)))
    return {
      ok: false,
      code: "rechazado-por-meta",
      error: "Revisa el responsable, la versión y la conexión.",
    };
  const result = await sendTemplateMessage({
    phone: input.phone,
    templateName: input.templateName,
    line: input.line,
    customerId: input.customerId,
    senderId: session.uid,
  });
  if (result.ok) {
    revalidatePath("/panel/leads");
    revalidatePath("/panel/clientes");
  }
  return result;
}

export async function configureLine(data: FormData) {
  const s = await requireAuth();
  if (s.roleEnum !== "ADMIN") return "Sin permiso.";
  const id = String(data.get("id") ?? "").trim(),
    label = String(data.get("label") ?? "").trim();
  const branchId = String(data.get("branch") ?? "") || null;
  const enabled = data.has("enabled");
  if (!/^[0-9]{4,32}$/.test(id) || !label || label.length > 64)
    return "Comprueba el identificador empresarial y el nombre.";
  try {
    await getPrisma().$transaction(
      async (tx) => {
        if (branchId)
          await tx.branch.findFirstOrThrow({
            where: { id: branchId, isActive: true },
          });
        const old = await tx.messagingLine.findUnique({ where: { id } });
        const intakeSellerId = data.has("intakeSeller")
          ? String(data.get("intakeSeller") ?? "") || null
          : old?.intakeSellerId ?? null;
        const intakeChanged = intakeSellerId !== old?.intakeSellerId || branchId !== old?.branchId;
        if (intakeSellerId && intakeChanged) {
          const seller = branchId && await tx.user.findFirst({
            where: { id: intakeSellerId, branchId, isActive: true, role: { in: ["VENDEDOR", "LIDER_VENTAS"] } },
            select: { id: true },
          });
          if (!seller) throw Error("INTAKE_SELLER");
        }
        if (
          (old?.updatedAt.toISOString() ?? "") !==
          String(data.get("version") ?? "")
        )
          throw Error("STALE");
        if (
          old &&
          old.branchId !== branchId &&
          (await tx.whatsAppMessage.count({ where: { businessNumberId: id } }))
        )
          throw Error("HISTORY");
        await tx.messagingLine.upsert({
          where: { id },
          create: { id, label, branchId, enabled, intakeSellerId },
          update: { label, branchId, enabled, intakeSellerId },
        });
        await tx.userAuditLog.create({
          data: {
            actorUserId: s.uid,
            action: "WHATSAPP_LINE_CONFIGURED",
            targetType: "MessagingLine",
            targetId: id,
            description: JSON.stringify({
              previous: old,
              branchId,
              label,
              enabled,
              intakeSellerId,
            }),
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
    revalidatePath("/panel/clientes", "layout");
    revalidatePath("/panel/clientes/atencion");
    revalidatePath("/panel/configuracion/equipo");
    return "";
  } catch (error) {
    if (error instanceof Error && error.message === "INTAKE_SELLER") {
      return "Selecciona un vendedor activo de la sucursal de la línea.";
    }
    return "Revisa la versión y la sucursal. Una línea con historial conserva su sede.";
  }
}
