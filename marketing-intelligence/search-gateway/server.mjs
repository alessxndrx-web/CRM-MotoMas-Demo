import { createServer } from "node:http"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { createSearch, SearchError } from "./gateway.mjs"

const stateDir = process.env.MI_SEARCH_STATE
const rawLimit = Number(process.env.MI_BRAVE_MONTHLY_LIMIT ?? 0)
const monthlyLimit = Number.isInteger(rawLimit) ? Math.min(950, Math.max(0, rawLimit)) : 0

function reserveBrave() {
  if (!stateDir || monthlyLimit === 0) return false
  const month = new Date().toISOString().slice(0, 7)
  try {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 })
    const path = join(stateDir, month + ".count")
    let count = 0
    try { count = Number(readFileSync(path, "utf8")) }
    catch (error) { if (error.code !== "ENOENT") throw error }
    if (!Number.isSafeInteger(count) || count < 0 || count >= monthlyLimit) return false
    writeFileSync(path + ".tmp", String(count + 1), { mode: 0o600 })
    renameSync(path + ".tmp", path)
    return true
  } catch {
    return false
  }
}

const search = createSearch({
  braveKey: process.env.BRAVE_SEARCH_API_KEY,
  searxUrl: process.env.MI_SEARX_URL ?? "http://127.0.0.1:18888",
  reserveBrave,
})

const server = createServer({ requestTimeout: 12_000 }, async (request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8")
  response.setHeader("Cache-Control", "no-store")
  response.setHeader("X-Content-Type-Options", "nosniff")
  const reply = (status, payload) => response.writeHead(status).end(JSON.stringify(payload))
  if (request.headers.origin) return reply(403, { error: "no_browser_origin" })
  if (request.method === "GET" && request.url === "/health") return reply(200, { status: "ok" })
  if (request.method !== "POST" || request.url !== "/search") return reply(404, { error: "not_found" })
  if (request.headers["content-type"] !== "application/json") return reply(415, { error: "json_required" })
  try {
    let body = ""
    for await (const chunk of request) {
      body += chunk
      if (Buffer.byteLength(body) > 4096) {
        reply(413, { error: "body_too_large" })
        return
      }
    }
    let input
    try { input = JSON.parse(body) }
    catch { return reply(400, { error: "invalid_json" }) }
    if (!input || Array.isArray(input) || typeof input !== "object") return reply(400, { error: "invalid_json" })
    const result = await search(input)
    console.log(JSON.stringify({
      at: new Date().toISOString(), operation: "search", provider: result.provider,
      count: result.results.length, cached: result.cached, fallback: result.fallback,
      latencyMs: result.latencyMs,
    }))
    return reply(200, result)
  } catch (error) {
    const status = error instanceof SearchError ? error.status : 500
    const code = error instanceof SearchError ? error.message : "search_error"
    console.log(JSON.stringify({ at: new Date().toISOString(), operation: "search", status, code }))
    return reply(status, { error: code })
  }
})
server.listen(Number(process.env.PORT ?? 7861), process.env.MI_LISTEN_HOST ?? "0.0.0.0")
