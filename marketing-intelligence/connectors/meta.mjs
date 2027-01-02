import { createHmac } from "node:crypto"
import { ConnectorError, jsonRequest } from "./http.mjs"

const host = "https://graph.facebook.com"
const adNode = (value) => "act_" + id(value.replace(/^act_/, ""))
const id = (value) => {
  if (typeof value !== "string" || !/^\d{1,24}$/.test(value)) throw new Error("Identificador Meta inválido")
  return value
}
const edge = (parent, name) => (value) => parent(value) + "/" + name
const object = (path, fields) => ({ path, fields, list: false })
const list = (path, fields) => ({ path, fields, list: true })
const endpoints = {
  account: object(adNode, "id,name,currency,account_status"),
  businesses: list(() => "me/businesses", "id,name,verification_status"),
  accounts: list(edge(id, "owned_ad_accounts"), "id,name,account_status,currency,timezone_name"),
  sharedAccounts: list(edge(id, "client_ad_accounts"), "id,name,account_status,currency,timezone_name"),
  campaigns: list(edge(adNode, "campaigns"), "id,name,status,effective_status,objective,daily_budget,lifetime_budget"),
  adsets: list(edge(adNode, "adsets"), "id,campaign_id,name,status,effective_status,daily_budget,lifetime_budget,optimization_goal"),
  ads: list(edge(adNode, "ads"), "id,campaign_id,adset_id,name,status,effective_status,creative{id,name}"),
  creatives: list(edge(adNode, "adcreatives"), "id,name,object_type,thumbnail_url"),
  insights: list(edge(adNode, "insights"), "account_currency,campaign_id,adset_id,ad_id,impressions,reach,frequency,spend,inline_link_clicks,actions"),
  audiences: list(edge(adNode, "customaudiences"), "id,name,subtype,delivery_status"),
  pages: list(() => "me/accounts", "id,name,instagram_business_account{id,username}"),
  whatsappAccounts: list(edge(id, "owned_whatsapp_business_accounts"), "id,name"),
  whatsappPhoneStatus: list(edge(id, "phone_numbers"), "id,verified_name,quality_rating"),
  datasets: list(edge(id, "datasets"), "id,name"),
  pixels: list(edge(adNode, "adspixels"), "id,name"),
  permissions: list(() => "me/permissions", "permission,status"),
  leadForms: list(edge(id, "leadgen_forms"), "id,name,status,created_time"),
  leadOrigin: object(id, "id,created_time,ad_id,adset_id,campaign_id,form_id,is_organic"),
  adsLibrary: list(() => "ads_archive", "id,page_name,ad_delivery_start_time,ad_delivery_stop_time,ad_snapshot_url"),
}

function parameters(operation, opts) {
  if (operation === "insights") {
    const { since, until, level = "ad" } = opts
    const iso = /^\d{4}-\d{2}-\d{2}$/
    if (!iso.test(since) || !iso.test(until) || since > until || !["account", "campaign", "adset", "ad"].includes(level)) {
      throw new Error("Ventana o nivel de Insights inválido")
    }
    return { time_range: JSON.stringify({ since, until }), level }
  }
  if (operation === "adsLibrary") {
    const term = opts.searchTerms?.trim()
    if (!term || term.length > 100 || /@|\d{8,}/.test(term)) throw new Error("Término público requerido")
    return { ad_type: "POLITICAL_AND_ISSUE_ADS", ad_reached_countries: '["NI"]', search_terms: term }
  }
  return {}
}

export function createMetaReader({ token, appSecret, version = "v27.0", fetcher, audit, wait, maxPages = 8 } = {}) {
  if (!/^v\d{2}\.0$/.test(version)) throw new Error("Versión Graph inválida")
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 20) throw new Error("Límite de páginas inválido")
  const cache = new Map()
  return async (operation, nodeId, options = {}) => {
    if (!Object.hasOwn(endpoints, operation)) throw new Error("Operación Meta no permitida")
    if (!token) throw new ConnectorError("Meta sin credenciales", 401)
    const spec = endpoints[operation]
    const url = new URL(host + "/" + version + "/" + spec.path(nodeId))
    url.search = new URLSearchParams({ fields: spec.fields, ...parameters(operation, options) })
    if (spec.list) url.searchParams.set("limit", "100")
    const key = url.href
    const entry = cache.get(key)
    if (operation !== "leadOrigin" && entry && Date.now() - entry.at < 30_000) return structuredClone(entry.body)
    if (appSecret) url.searchParams.set("appsecret_proof", createHmac("sha256", appSecret).update(token).digest("hex"))
    const seen = new Set()
    const rows = new Map()
    for (let page = 0; page < maxPages; page += 1) {
      const body = await jsonRequest(url, { method: "GET", headers: { Authorization: "Bearer " + token } }, { fetcher, operation, audit, wait })
      if (!body || typeof body !== "object" || Array.isArray(body) || body.error) throw new ConnectorError("Esquema Graph inválido", 502)
      if (!spec.list) {
        if (typeof body.id !== "string") throw new ConnectorError("Objeto Graph sin identificador", 502)
        return body
      }
      if (!Array.isArray(body.data) || body.data.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
        throw new ConnectorError("Página Graph inválida", 502)
      }
      for (const row of body.data) rows.set(typeof row.id === "string" ? row.id : JSON.stringify(row), row)
      if (!body.paging?.next) {
        const result = { data: [...rows.values()] }
        if (cache.size >= 48) cache.delete(cache.keys().next().value)
        cache.set(key, { at: Date.now(), body: structuredClone(result) })
        return result
      }
      const after = body.paging?.cursors?.after
      if (typeof after !== "string" || after.length > 4096 || seen.has(after)) throw new ConnectorError("Cursor Graph inválido", 502)
      seen.add(after)
      url.searchParams.set("after", after)
    }
    throw new ConnectorError("Consulta incompleta. Reduzca el periodo o divida la consulta.", 422)
  }
}
