import { activeLines } from "@/server/whatsapp/lines";
import { Prisma } from "@prisma/client";

import { phoneMatchKeys, whatsAppPhone } from "@/server/crm/shared";
import { getPrisma } from "@/server/db/prisma";
import { logMetaInfo, logMetaWarn } from "@/server/meta/log";
import {
  checkWhatsAppCredentials,
  sendWhatsAppTemplate,
  sendWhatsAppText,
  type WhatsAppApiResult,
} from "@/server/whatsapp/client";
import type {
  WhatsAppInboundMessage,
  WhatsAppStatusUpdate,
} from "@/server/whatsapp/payload";
import {
  WHATSAPP_WELCOME_MESSAGE_ES,
  approvedTemplateLanguage,
  isWithinServiceWindow,
  shouldAdvanceStatus,
  whatsAppSendErrorMessages,
  type WhatsAppSendErrorCode,
  type WhatsAppSendResult,
} from "@/server/whatsapp/shared";

/**
 * El servicio de WhatsApp: entrada de mensajes, salida de mensajes y las
 * devoluciones de estado.
 *
 * ## Qué se registra y qué no
 *
 * Sólo se guarda una fila de salida cuando el envío **llegó a intentarse contra
 * la API**. Un envío rechazado aquí —fuera de ventana, sin credenciales, con una
 * plantilla no aprobada— nunca llegó a Meta, no tiene `wa_message_id` y no hay
 * nada que correlacionar después: guardarlo llenaría el hilo de mensajes que el
 * cliente nunca pudo recibir. Un envío que sí salió y Meta rechazó sí se guarda,
 * como FALLIDO, porque eso sí ocurrió.
 *
 * Un mensaje **entrante** se guarda siempre, aunque su teléfono no corresponda a
 * ningún `Lead` ni `Customer`. Es la misma regla que `MetaUnmappedLead` fijó para
 * Lead Ads: no se pierde algo real por no saber a quién atribuírselo.
 */

/** Los códigos que significan "nunca salió", y por tanto no dejan fila. */
const NEVER_ATTEMPTED: WhatsAppSendErrorCode[] = [
  "fuera-de-ventana",
  "sin-numero-configurado",
  "sin-token-configurado",
  "plantilla-no-aprobada",
  "telefono-invalido",
  "mensaje-vacio",
];

/**
 * A quién pertenece un teléfono.
 *
 * Patch CRM-INT3 — **se compara en todas sus formas y no se adivina.** Antes
 * era igualdad exacta y «el más reciente»: Meta entrega `505XXXXXXXX` y el
 * panel guarda `XXXXXXXX`, así que un cliente tecleado en el panel nunca
 * recibía sus mensajes; y cuando dos clientes compartían teléfono, el mensaje
 * se colgaba del último que se hubiera registrado.
 *
 * Ahora las candidatas se buscan con `phoneMatchKeys` (la misma equivalencia
 * que usa la identidad del CRM) y, si el número pertenece a **más de un
 * cliente** —directamente o por un lead ya convertido—, el mensaje **no se
 * asocia a ninguno** (`ambiguous`). El hilo se sigue viendo por teléfono en la
 * ficha de cada uno: es la conversación de ese número, no la de una persona.
 *
 * Con un solo cliente, el lead asociado es el más reciente **de ese cliente**;
 * un lead sin convertir con el mismo número podría ser otra persona y no se
 * cuelga del cliente. Sin clientes, el lead más reciente del número, como
 * antes: son prospectos y el hilo se lee por teléfono igualmente.
 */
export async function resolveOwnerByPhone(phone: string): Promise<{
  leadId: string | null;
  customerId: string | null;
  ambiguous: boolean;
}> {
  const keys = phoneMatchKeys(phone);
  if (!keys.length) return { leadId: null, customerId: null, ambiguous: false };
  const prisma = getPrisma();

  const [leads, customers] = await Promise.all([
    prisma.lead.findMany({
      where: { phone: { in: keys } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, customerId: true },
    }),
    prisma.customer.findMany({
      where: { phoneNormalized: { in: keys } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true },
    }),
  ]);

  const owners = new Set([
    ...customers.map((customer) => customer.id),
    ...leads.flatMap((lead) => (lead.customerId ? [lead.customerId] : [])),
  ]);
  if (owners.size > 1)
    return { leadId: null, customerId: null, ambiguous: true };
  if (owners.size === 1) {
    const [customerId] = [...owners];
    const lead = leads.find((row) => row.customerId === customerId);
    return { leadId: lead?.id ?? null, customerId, ambiguous: false };
  }
  if (leads.length > 1)
    return { leadId: null, customerId: null, ambiguous: true };
  return { leadId: leads[0]?.id ?? null, customerId: null, ambiguous: false };
}

/**
 * El `createdAt` del último ENTRANTE: la única fuente de la ventana de 24 h.
 * Patch CRM-INT3: en cualquiera de las formas del número; si no, un lead del
 * panel (`8888XXXX`) no veía nunca lo que el cliente escribió desde
 * `505 8888XXXX` y toda respuesta salía «fuera de ventana».
 */
export async function lastInboundAt(
  phone: string,
  line = process.env.WHATSAPP_PHONE_NUMBER_ID,
  customerId?: string,
): Promise<Date | null> {
  const row = await getPrisma().whatsAppMessage.findFirst({
    where: {
      businessNumberId: line ?? null,
      customerId,
      phone: { in: phoneMatchKeys(phone) },
      direction: "ENTRANTE",
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return row?.createdAt ?? null;
}

function failure(
  code: WhatsAppSendErrorCode,
  detail?: string,
): WhatsAppSendResult {
  return {
    ok: false,
    code,
    error: detail
      ? `${whatsAppSendErrorMessages[code]} (${detail})`
      : whatsAppSendErrorMessages[code],
  };
}

async function persistOutcome(input: {
  senderId?: string;
  line?: string;
  customerId?: string;
  phone: string;
  body: string | null;
  templateName: string | null;
  result: WhatsAppApiResult;
}): Promise<WhatsAppSendResult> {
  const { phone, body, templateName, result } = input;

  if (!result.ok && NEVER_ATTEMPTED.includes(result.failure.code)) {
    return failure(result.failure.code, result.failure.detail);
  }

  const owner = input.customerId
    ? { customerId: input.customerId, leadId: null }
    : await resolveOwnerByPhone(phone);
  const prisma = getPrisma();

  if (!result.ok) {
    // Salió y Meta lo rechazó: eso sí pasó, y queda registrado sin `wa_message_id`
    // porque nunca lo hubo.
    await prisma.whatsAppMessage.create({
      data: {
        direction: "SALIENTE",
        senderId: input.senderId,
        origin: input.senderId ? "CRM" : "AUTO",
        businessNumberId: input.line ?? process.env.WHATSAPP_PHONE_NUMBER_ID,
        phone,
        body,
        templateName,
        status: "FALLIDO",
        leadId: owner.leadId,
        customerId: owner.customerId,
      },
    });
    logMetaWarn("envío de WhatsApp rechazado por Meta", {
      phone,
      detalle: result.failure.detail,
    });
    return failure(result.failure.code, result.failure.detail);
  }

  const created = await prisma.whatsAppMessage.create({
    data: {
      direction: "SALIENTE",
      senderId: input.senderId,
      origin: input.senderId ? "CRM" : "AUTO",
      businessNumberId: input.line ?? process.env.WHATSAPP_PHONE_NUMBER_ID,
      phone,
      waMessageId: result.waMessageId,
      body,
      templateName,
      status: "PENDIENTE",
      leadId: owner.leadId,
      customerId: owner.customerId,
    },
    select: { id: true },
  });

  await drainStatus(
    result.waMessageId,
    input.line ?? process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
  );
  return { ok: true, messageId: created.id, waMessageId: result.waMessageId };
}

/**
 * Texto libre. Comprueba la ventana de 24 h **en el servidor** antes de gastar
 * la llamada: la pantalla también la comprueba, pero esa comprobación es una
 * comodidad, no la barrera.
 */
export async function sendFreeTextMessage(input: {
  senderId?: string;
  line?: string;
  customerId?: string;
  phone: string;
  body: string;
  now?: Date;
}): Promise<WhatsAppSendResult> {
  const phone = whatsAppPhone(input.phone ?? "");
  if (phone.length < 8) return failure("telefono-invalido");

  const body = (input.body ?? "").trim();
  if (!body) return failure("mensaje-vacio");

  const missing = checkWhatsAppCredentials(input.line);
  if (missing) return failure(missing.code, missing.detail);

  const inbound = await lastInboundAt(phone, input.line, input.customerId);
  if (!isWithinServiceWindow(inbound, input.now ?? new Date())) {
    // No se degrada a plantilla por su cuenta: cuál plantilla es una decisión de
    // negocio, y mandar otra cosa distinta de lo que se escribió sería peor que
    // no mandar nada.
    return failure("fuera-de-ventana");
  }

  const result = await sendWhatsAppText(phone, body, input.line);
  return persistOutcome({
    customerId: input.customerId,
    line: input.line,
    senderId: input.senderId,
    phone,
    body,
    templateName: null,
    result,
  });
}

/** Plantilla aprobada: el único envío permitido fuera de la ventana. */
export async function sendTemplateMessage(input: {
  senderId?: string;
  line?: string;
  customerId?: string;
  phone: string;
  templateName: string;
}): Promise<WhatsAppSendResult> {
  const phone = whatsAppPhone(input.phone ?? "");
  if (phone.length < 8) return failure("telefono-invalido");

  const templateName = (input.templateName ?? "").trim();
  if (!approvedTemplateLanguage(templateName)) {
    return failure(
      "plantilla-no-aprobada",
      templateName ? `"${templateName}"` : "sin nombre",
    );
  }

  const missing = checkWhatsAppCredentials(input.line);
  if (missing) return failure(missing.code, missing.detail);

  const result = await sendWhatsAppTemplate(phone, templateName, input.line);
  return persistOutcome({
    customerId: input.customerId,
    line: input.line,
    senderId: input.senderId,
    phone,
    body: null,
    templateName,
    result,
  });
}

/**
 * Un mensaje entrante.
 *
 * Idempotente por `wa_message_id`: Meta reenvía la entrega ante cualquier
 * respuesta que no sea 200, y el reenvío no debe duplicar la fila ni disparar
 * una segunda bienvenida.
 */
export async function ingestInboundMessage(
  message: WhatsAppInboundMessage,
): Promise<{ messageId: string; created: boolean; autoReplied: boolean }> {
  const prisma = getPrisma();
  const phone = whatsAppPhone(message.from);

  const lineId =
    message.businessNumberId ?? process.env.WHATSAPP_PHONE_NUMBER_ID;
  const line = (await activeLines()).find((l) => l.id === lineId);
  const owner = await resolveOwnerByPhone(phone);
  if (
    (lineId && !line) ||
    (line?.branchId &&
      ((owner.customerId &&
        !(await prisma.customer.count({
          where: { id: owner.customerId, branchId: line.branchId },
        }))) ||
        (owner.leadId &&
          !(await prisma.lead.count({
            where: { id: owner.leadId, branchId: line.branchId },
          })))))
  ) {
    owner.customerId = null;
    owner.leadId = null;
    owner.ambiguous = true;
  }

  let messageId: string;
  let created: boolean;
  try {
    const row = await prisma.whatsAppMessage.create({
      data: {
        direction: message.mobile ? "SALIENTE" : "ENTRANTE",
        origin: message.mobile ? "APP" : "CLIENTE",
        businessNumberId: lineId,
        mediaId: message.mediaId,
        mediaType: message.mediaId ? message.type : null,
        createdAt: message.sentAt ? new Date(message.sentAt) : undefined,
        phone,
        waMessageId: message.waMessageId,
        body: message.body,
        // Un entrante nace ENTREGADO: llegó. Los estados de entrega son de lo
        // que enviamos nosotros, no de lo que recibimos.
        status: message.mobile ? "ENVIADO" : "ENTREGADO",
        leadId: owner.leadId,
        customerId: owner.customerId,
      },
      select: { id: true },
    });
    messageId = row.id;
    created = true;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const winner = await prisma.whatsAppMessage.findUnique({
        where: { waMessageId: message.waMessageId },
        select: { id: true },
      });
      if (!winner) throw error;
      logMetaInfo("mensaje de WhatsApp reentregado, ya estaba registrado", {
        waMessageId: message.waMessageId,
      });
      if (message.mobile) await drainStatus(message.waMessageId, lineId ?? "");
      return { messageId: winner.id, created: false, autoReplied: false };
    }
    throw error;
  }

  if (owner.ambiguous) {
    logMetaInfo(
      "mensaje de WhatsApp de un número que comparten varios clientes: no se asocia",
      {
        phone,
      },
    );
  } else if (!owner.leadId && !owner.customerId) {
    // No es un error: alguien puede escribir sin haber dejado nunca un lead. El
    // mensaje se guarda igual y queda sin dueño hasta que exista uno.
    logMetaInfo("mensaje de WhatsApp sin lead ni cliente asociado", { phone });
  }

  if (owner.customerId && !message.mobile)
    await prisma.customer.updateMany({
      where: { id: owner.customerId, deskClosed: true },
      data: { deskClosed: false },
    });
  if (message.mobile) await drainStatus(message.waMessageId, lineId ?? "");
  const autoReplied =
    !!line &&
    !owner.ambiguous &&
    !message.mobile &&
    (await maybeAutoReply(phone, line.id));
  return { messageId, created, autoReplied };
}

/**
 * La bienvenida, **sólo en el primer contacto**.
 *
 * "Primero" se decide contando las filas de ese teléfono después de insertar la
 * entrante: si hay exactamente una, la que se acaba de crear es la primera que
 * ha existido nunca. Contar contra la bitácora en vez de llevar una marca aparte
 * hace que un reenvío, un mensaje concurrente o una respuesta anterior fallida no
 * puedan producir una segunda bienvenida.
 *
 * Nunca lanza: una cortesía que falla no puede provocar que el webhook responda
 * algo distinto de 200, porque Meta reenviaría el MISMO mensaje entrante y el
 * cliente acabaría con la conversación duplicada por un saludo.
 */
async function maybeAutoReply(phone: string, line: string): Promise<boolean> {
  try {
    const total = await getPrisma().whatsAppMessage.count({
      where: {
        OR: [{ businessNumberId: line }, { businessNumberId: null }],
        phone: { in: phoneMatchKeys(phone) },
      },
    });
    if (total !== 1) return false;

    const result = await sendFreeTextMessage({
      phone,
      line,
      body: WHATSAPP_WELCOME_MESSAGE_ES,
    });

    if (!result.ok) {
      logMetaWarn("no se pudo enviar la bienvenida automática", {
        phone,
        code: result.code,
      });
      return false;
    }

    logMetaInfo("bienvenida automática enviada (primer contacto)", { phone });
    return true;
  } catch (error) {
    logMetaWarn("fallo enviando la bienvenida automática", {
      phone,
      error: error instanceof Error ? error.message : "desconocido",
    });
    return false;
  }
}

// Queue the receipt first. The sender and the webhook can commit in either order.
// Serialize only the receipt reconciliation, never the network request.
async function drainStatus(
  waMessageId: string,
  businessNumberId: string,
): Promise<"actualizado" | "sin-cambio" | "desconocido"> {
  return getPrisma().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"wa:" + waMessageId}))`;
    const message = await tx.whatsAppMessage.findFirst({
      where: {
        waMessageId,
        direction: "SALIENTE",
        businessNumberId: businessNumberId || null,
      },
      select: { id: true, status: true },
    });
    if (!message) return "desconocido";
    const where = { businessNumberId, waMessageId };
    const pending = await tx.pendingMessageStatus.findMany({
      where,
      orderBy: { receivedAt: "asc" },
    });
    let status = message.status;
    for (const p of pending)
      if (shouldAdvanceStatus(status, p.status)) status = p.status;
    // Delete only the statuses observed, never a newer unseen callback.
    if (pending.length)
      await tx.pendingMessageStatus.deleteMany({
        where: { ...where, status: { in: pending.map((p) => p.status) } },
      });
    if (status === message.status) return "sin-cambio";
    await tx.whatsAppMessage.update({
      where: { id: message.id },
      data: { status },
    });
    return "actualizado";
  });
}
export async function applyStatusUpdate(update: WhatsAppStatusUpdate) {
  const businessNumberId =
    update.businessNumberId ?? process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
  const { waMessageId, status } = update;
  await getPrisma().pendingMessageStatus.createMany({
    data: [{ waMessageId, status, businessNumberId }],
    skipDuplicates: true,
  });
  return drainStatus(waMessageId, businessNumberId);
}
