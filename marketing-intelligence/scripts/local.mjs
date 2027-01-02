import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const cwd = fileURLToPath(new URL("../", import.meta.url))
const input = process.argv[2] ?? "status"
const actions = {
  prepare: ["config", "--quiet"],
  up: ["up", "-d", "--wait", "--wait-timeout", "900"],
  status: ["ps"],
  stop: ["stop"],
  import: ["exec", "-T", "n8n", "n8n", "import:workflow", "--separate", "--input=/opt/motomas/workflows"],
}
if (!Object.hasOwn(actions, input)) throw new Error("Uso: local.mjs prepare|up|status|stop|import")

const envFile = new URL("../.env.local", import.meta.url)
if (!existsSync(envFile)) {
  if (input !== "up" && input !== "prepare") throw new Error("Ejecute prepare primero")
  const content = readFileSync(new URL("../.env.example", import.meta.url), "utf8")
  const generated = content.replace(/^(MI_(?:POSTGRES_PASSWORD|N8N_PASSWORD|METABASE_PASSWORD|REPORT_PASSWORD|N8N_KEY|METABASE_KEY|METABASE_SESSION_KEY|SEARX_SECRET))=$/gm,
    (_, name) => name + "=" + randomBytes(32).toString("hex"))
  writeFileSync(envFile, generated, { flag: "wx", mode: 0o600 })
}
const result = spawnSync("docker", [
  "compose", "--env-file", ".env.local", "-f", "compose.marketing.yml", ...actions[input],
], { cwd, stdio: "inherit", windowsHide: true })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
