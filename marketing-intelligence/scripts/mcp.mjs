import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const home = homedir()
const codexPath = join(process.env.CODEX_HOME ?? join(home, ".codex"), "config.toml")
const antigravityPath = join(home, ".gemini", "config", "mcp_config.json")
const gateway = fileURLToPath(new URL("../mcp/search.mjs", import.meta.url))
const brave = fileURLToPath(new URL("../mcp/node_modules/@brave/brave-search-mcp-server/dist/index.js", import.meta.url))
if (!existsSync(brave)) throw new Error("Ejecute npm ci --ignore-scripts --prefix marketing-intelligence/mcp primero")
const metaUrl = "https://mcp.facebook.com/ads"
const entries = {
  motomas_search: { command: process.execPath, args: [gateway] },
  motomas_brave: { command: process.execPath, args: [brave], disabled: true, enabledTools: ["brave_web_search"] },
  motomas_meta: { serverUrl: metaUrl, disabled: true },
}
function save(path, before, after) {
  if (before === after) return
  mkdirSync(dirname(path), { recursive: true })
  if (existsSync(path)) copyFileSync(path, path + ".motomas-" + Date.now() + ".bak")
  writeFileSync(path, after, { mode: 0o600 })
}
const original = existsSync(codexPath) ? readFileSync(codexPath, "utf8") : ""
const sections = Object.entries(entries).filter(([name]) => !original.includes("[mcp_servers." + name + "]")).map(([name, conf]) => {
  const stanza = ["[mcp_servers." + name + "]"]
  if (conf.serverUrl) stanza.push("url = " + JSON.stringify(conf.serverUrl))
  if (conf.command) stanza.push("command = " + JSON.stringify(conf.command), "args = " + JSON.stringify(conf.args))
  if (conf.disabled) stanza.push("enabled = false")
  if (conf.enabledTools) stanza.push("enabled_tools = " + JSON.stringify(conf.enabledTools))
  return stanza.join("\n")
})
if (sections.length) save(codexPath, original, original.trimEnd() + "\n\n" + sections.join("\n\n") + "\n")
const beforeJson = existsSync(antigravityPath) ? readFileSync(antigravityPath, "utf8").replace(/^\uFEFF/, "") : "{}"
const config = JSON.parse(beforeJson.trim() || "{}")
config.mcpServers ??= {}
for (const [name, conf] of Object.entries(entries)) config.mcpServers[name] ??= conf
save(antigravityPath, beforeJson, JSON.stringify(config, null, 2) + "\n")
console.log("Codex y Antigravity: búsqueda local habilitada; Brave y Meta preparados y deshabilitados.")
