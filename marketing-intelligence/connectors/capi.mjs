import sdk from "facebook-nodejs-business-sdk"

const allowedEvents = new Set(["Lead", "Purchase"])
const actionSources = new Set(["website", "physical_store", "business_messaging"])

/** Prepara sólo la cabecera de un evento. No inicializa el SDK ni transmite datos. */
export function prepareConversion({ eventName, eventKey, occurredAt, actionSource }) {
  if (!allowedEvents.has(eventName) || !actionSources.has(actionSource)) throw new Error("Evento de conversión no admitido")
  if (typeof eventKey !== "string" || !/^mm_[a-z0-9_-]{8,90}$/i.test(eventKey)) throw new Error("Se requiere un identificador interno estable")
  const time = Date.parse(occurredAt)
  if (!Number.isFinite(time) || time > Date.now()) throw new Error("Fecha de conversión inválida")
  return new sdk.ServerEvent()
    .setEventName(eventName)
    .setEventTime(Math.floor(time / 1000))
    .setEventId(eventKey)
    .setActionSource(actionSource)
    .normalize()
}
