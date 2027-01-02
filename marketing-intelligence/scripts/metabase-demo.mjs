import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { parseEnv } from "node:util"

const base = new URL("../", import.meta.url)
const local = parseEnv(readFileSync(new URL(".env.local", base), "utf8"))
const port = Number(local.MI_METABASE_PORT ?? 13000)
if (!Number.isInteger(port) || port < 1024 || port > 65535 || !local.MI_REPORT_PASSWORD) {
  throw new Error("Se requiere una configuración Metabase local válida")
}
const url = "http://127.0.0.1:" + port
const runtime = new URL(".runtime/", base)
const credentialFile = new URL("metabase-demo.json", runtime)
let session
async function request(path, body, method = body === undefined ? "GET" : "POST") {
  const headers = { Accept: "application/json" }
  if (body !== undefined) headers["Content-Type"] = "application/json"
  if (session) headers["X-Metabase-Session"] = session
  const response = await fetch(url + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(35_000), redirect: "error",
  })
  if (!response.ok) throw new Error(method + " " + path + ": HTTP " + response.status)
  return response.status === 204 ? null : response.json()
}

await request("/api/health")
const properties = await request("/api/session/properties")
const token = properties["setup-token"]
if (!existsSync(credentialFile)) {
  if (!token) throw new Error("Instancia ya configurada. Asocie las vistas desde Metabase con la cuenta existente.")
  mkdirSync(runtime, { recursive: true, mode: 0o700 })
  writeFileSync(credentialFile, JSON.stringify({
    email: "metabase-demo@motomas.example",
    password: randomBytes(24).toString("base64url") + "Aa1!",
  }, null, 2), { flag: "wx", mode: 0o600 })
}
const credential = JSON.parse(readFileSync(credentialFile, "utf8"))
const login = token
  ? await request("/api/setup", {
    token, prefs: { site_locale: "es", site_name: "MotoMas Demo", allow_tracking: false },
    user: { ...credential, first_name: "MotoMas", last_name: "Demo" },
  })
  : await request("/api/session", { username: credential.email, password: credential.password })
session = login?.id
if (!session) throw new Error("No se inició sesión en Metabase")

try {
  const dbName = "MotoMas Demo · PostgreSQL"
  const databases = await request("/api/database")
  const existingDb = databases.data.find((db) => db.name === dbName)
  const database = existingDb ?? await request("/api/database", {
    name: dbName, engine: "postgres", is_on_demand: true,
    details: {
      host: "db", port: 5432, dbname: "marketing_demo",
      user: "marketing_report", password: local.MI_REPORT_PASSWORD,
      ssl: false, "schema-filters-type": "inclusion", "schema-filters-patterns": "reporting",
    },
  })
  const collections = await request("/api/collection")
  const collection = collections.find((value) => value.name === "MotoMas Demo") ??
    await request("/api/collection", { name: "MotoMas Demo", color: "#3b66a4", description: "Vistas ficticias para pruebas" })
  const cards = await request("/api/card")
  const boards = await request("/api/dashboard")
  const candidates = [["marketing", "Marketing"], ["ventas", "Ventas"], ["gerencia", "Gerencia"]]
  for (const [file, label] of candidates) {
    const sql = readFileSync(new URL("dashboards/" + file + ".sql", base), "utf8")
    const cardName = label + " · Indicadores ficticios"
    const data = { type: "native", database: database.id, native: { query: sql, "template-tags": {} } }
    const card = cards.find((row) => row.name === cardName && row.collection_id === collection.id) ??
      await request("/api/card", {
        name: cardName, dataset_query: data, collection_id: collection.id,
        description: "Prueba local con datos ficticios", display: "table", visualization_settings: {},
      })
    const board = boards.find((row) => row.name === label && row.collection_id === collection.id) ??
      await request("/api/dashboard", { name: label, collection_id: collection.id, description: "MotoMas Demo" })
    const detail = await request("/api/dashboard/" + board.id)
    if (!detail.dashcards?.some((row) => row.card_id === card.id)) {
      await request("/api/dashboard/" + board.id, {
        dashcards: [...(detail.dashcards ?? []), {
          id: -1, card_id: card.id, row: 0, col: 0, size_x: 18, size_y: 8,
          visualization_settings: {}, parameter_mappings: [], series: [],
        }],
      }, "PUT")
    }
    const results = await request("/api/card/" + card.id + "/query", {})
    if (!Array.isArray(results.data?.rows) || !results.data.rows.length) throw new Error("Consulta sin datos para " + label)
    console.log(label + ": " + url + "/dashboard/" + board.id + " (" + results.data.rows.length + " filas ficticias)")
  }
} finally {
  try { await request("/api/session", undefined, "DELETE") }
  catch { /* A session is local and expires under Metabase policy. */ }
}
