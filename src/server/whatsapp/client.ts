import {
  approvedTemplateLanguage,
  type WhatsAppSendErrorCode,
} from "@/server/whatsapp/shared";

/**
 * Llamadas de salida a la API de WhatsApp Cloud.
 *
 * Endpoint verificado contra la documentación vigente de Meta:
 *
 *   POST https://graph.facebook.com/{version}/{WHATSAPP_PHONE_NUMBER_ID}/messages
 *
 * y el `wamid` del mensaje enviado vuelve en `messages[0].id`, que es lo que
 * después correlaciona las devoluciones de estado.
 *
 * Las credenciales se leen con `process.env` en el punto de uso, igual que
 * `getSecret()` en `src/server/auth/session.ts` y que los tres `META_*` de
 * Meta-1. Nunca se guardan en la base.
 */

/**
 * Versión fijada. Es independiente a propósito de la de Lead Ads
 * (`GRAPH_API_VERSION` en `src/server/meta/ingest.ts`, hoy v21.0): son dos
 * productos con contratos distintos, y subir uno no debe obligar a revalidar el
 * otro. Al subirla, revisar la forma de `messages[].id` en la respuesta.
 */
const GRAPH_API_VERSION = "v23.0";
const GRAPH_API_HOST = "https://graph.facebook.com";

export type WhatsAppApiFailure = {
  code: WhatsAppSendErrorCode;
  detail: string;
};

export type WhatsAppApiResult =
  | { ok: true; waMessageId: string }
  | { ok: false; failure: WhatsAppApiFailure };

/**
 * El número emisor todavía no está dado de alta en producción, así que la falta
 * de esta variable es un estado esperado y tiene su propio código de error: el
 * vendedor que ve el mensaje no puede resolverlo, y decírselo con un fallo
 * genérico lo mandaría a buscar un problema suyo que no existe.
 */
function getAccessToken(id: string): string | null {
  if (!/^[0-9]{4,32}$/.test(id)) return null;
  return (
    process.env["WHATSAPP_ACCESS_TOKEN_" + id] ||
    (id === process.env.WHATSAPP_PHONE_NUMBER_ID
      ? process.env.WHATSAPP_ACCESS_TOKEN
      : null) ||
    null
  );
}

/** Lo que se puede comprobar antes de gastar una llamada de red. */
export function checkWhatsAppCredentials(
  line = process.env.WHATSAPP_PHONE_NUMBER_ID,
): WhatsAppApiFailure | null {
  if (process.env.WHATSAPP_SEND_ENABLED !== "true" || !line) {
    return {
      code: "sin-numero-configurado",
      detail: "WHATSAPP_PHONE_NUMBER_ID no configurado",
    };
  }
  if (!getAccessToken(line)) {
    return {
      code: "sin-token-configurado",
      detail: "WHATSAPP_ACCESS_TOKEN no configurado",
    };
  }
  return null;
}

async function postToGraph(
  body: unknown,
  line = process.env.WHATSAPP_PHONE_NUMBER_ID,
): Promise<WhatsAppApiResult> {
  const missing = checkWhatsAppCredentials(line);
  if (missing) return { ok: false, failure: missing };

  const phoneNumberId = line;
  const token = getAccessToken(line ?? "");
  const url = `${GRAPH_API_HOST}/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(12000),
      redirect: "error",
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    return {
      ok: false,
      failure: {
        code: "rechazado-por-meta",
        detail: `no se pudo contactar la API: ${
          error instanceof Error ? error.message : "desconocido"
        }`,
      },
    };
  }

  if (!response.ok) {
    // Never relay vendor error bodies, which can contain personal data.
    const detail = `la API respondió ${response.status}`;
    return { ok: false, failure: { code: "rechazado-por-meta", detail } };
  }

  const parsed: unknown = await response.json();
  const waMessageId = extractWaMessageId(parsed);
  if (!waMessageId) {
    return {
      ok: false,
      failure: {
        code: "rechazado-por-meta",
        detail: "la API aceptó el envío pero no devolvió el id del mensaje",
      },
    };
  }

  return { ok: true, waMessageId };
}

function extractWaMessageId(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const messages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || !messages.length) return null;
  const first = messages[0];
  if (typeof first !== "object" || first === null) return null;
  const id = (first as { id?: unknown }).id;
  return typeof id === "string" && id ? id : null;
}

/** Texto libre. Meta sólo lo acepta dentro de la ventana de 24 h. */
export function sendWhatsAppText(
  phone: string,
  body: string,
  line?: string,
): Promise<WhatsAppApiResult> {
  return postToGraph(
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "text",
      text: { preview_url: false, body },
    },
    line,
  );
}

/**
 * Plantilla aprobada, el único envío permitido fuera de la ventana.
 *
 * El idioma sale del registro de plantillas aprobadas, no de un parámetro: Meta
 * rechaza el envío si el idioma no es exactamente el de la plantilla aprobada, y
 * dejarlo elegir desde fuera invitaría a ese error.
 *
 * Sin componentes: la plantilla de apertura no lleva variables. Una con
 * variables necesitaría `components`, y eso es gestión de plantillas — fuera del
 * alcance de este parche.
 */
export function sendWhatsAppTemplate(
  phone: string,
  templateName: string,
  line?: string,
): Promise<WhatsAppApiResult> {
  const language = approvedTemplateLanguage(templateName);
  if (!language) {
    return Promise.resolve({
      ok: false,
      failure: {
        code: "plantilla-no-aprobada",
        detail: `la plantilla "${templateName}" no está registrada como aprobada`,
      },
    });
  }

  return postToGraph(
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "template",
      template: { name: templateName, language: { code: language } },
    },
    line,
  );
}

// Separate opt-in. A media read must never enable sending.
export function canFetchMedia(line: string) {
  return (
    process.env.WHATSAPP_MEDIA_ENABLED === "true" && !!getAccessToken(line)
  );
}

const formats = new Map([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["audio/ogg", "ogg"],
  ["audio/mpeg", "mp3"],
  ["video/mp4", "mp4"],
]);
export async function fetchMedia(line: string, id: string) {
  if (!canFetchMedia(line) || !/^[0-9]{1,40}$/.test(id)) return null;
  const cap = 5 * 1024 * 1024;
  const read = (url: string) =>
    fetch(url, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + getAccessToken(line) },
    });
  const meta = await read(
    GRAPH_API_HOST +
      "/" +
      GRAPH_API_VERSION +
      "/" +
      id +
      "?phone_number_id=" +
      line,
  );
  if (!meta.ok) return null;
  const info = await meta.json();
  const ext = formats.get(info.mime_type);
  if (
    !ext ||
    !Number.isSafeInteger(info.file_size) ||
    info.file_size <= 0 ||
    info.file_size > cap
  )
    return null;
  const url = new URL(info.url);
  if (
    url.origin !== "https://lookaside.fbsbx.com" ||
    url.username ||
    url.password
  )
    return null;
  const response = await read(url.href);
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  const bytes = new Uint8Array(info.file_size);
  let used = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (used + value.length > bytes.length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, used);
    used += value.length;
  }
  if (used !== bytes.length) return null;
  const digest = Buffer.from(await crypto.subtle.digest("SHA-256", bytes));
  if (
    ![digest.toString("hex"), digest.toString("base64")].includes(info.sha256)
  )
    return null;
  return { bytes, ext };
}
