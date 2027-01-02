import { ConnectorError, jsonRequest } from "./http.mjs"

export function createGoogleReader({ token, fetcher, audit } = {}) {
  return async function read(operation, property, { startDate, endDate } = {}) {
    if (!token) throw new ConnectorError("Google sin credenciales", 401)
    const iso = /^\d{4}-\d{2}-\d{2}$/
    if (!iso.test(startDate) || !iso.test(endDate) || startDate > endDate) throw new Error("Ventana Google inválida")
    let url, payload
    if (operation === "ga4" && /^\d+$/.test(property)) {
      url = "https://analyticsdata.googleapis.com/v1beta/properties/" + property + ":runReport"
      payload = {
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "date" }, { name: "eventName" }, { name: "sessionSourceMedium" }],
        metrics: [{ name: "eventCount" }, { name: "sessions" }, { name: "keyEvents" }],
        limit: 1000,
      }
    } else if (operation === "search-console" && /^sc-domain:[a-z0-9.-]+$/i.test(property)) {
      url = "https://searchconsole.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(property) + "/searchAnalytics/query"
      payload = { startDate, endDate, dimensions: ["date", "device", "page"], rowLimit: 1000, dataState: "final" }
    } else throw new Error("Operación o propiedad Google no admitida")
    const body = await jsonRequest(url, {
      method: "POST",  // Both documented endpoints are queries.
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }, { fetcher, audit, operation })
    if (!body || typeof body !== "object" || Array.isArray(body) || (body.rows !== undefined && !Array.isArray(body.rows))) {
      throw new ConnectorError("Esquema Google inválido", 502)
    }
    const rows = body.rows ?? []
    return { rows, mayBeTruncated: rows.length === 1000 }
  }
}
