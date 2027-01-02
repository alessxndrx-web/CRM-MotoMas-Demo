import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

const client = new Client({ name: "motomas-verification", version: "1.0.0" })
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("./search.mjs", import.meta.url))],
})
try {
  await client.connect(transport)
  const schema = await client.listTools()
  assert.deepEqual(schema.tools.map((tool) => tool.name), ["motomas_public_search"])
  const result = await client.callTool({ name: "motomas_public_search", arguments: { query: "Nicaragua" } })
  assert.ok(!result.isError, JSON.stringify(result))
  const body = JSON.parse(result.content[0].text)
  assert.ok(body.results.length > 0, "Search must return real sources")
  console.log(JSON.stringify({ provider: body.provider, cache: body.cached, urls: body.results.map((x) => x.url), latencyMs: body.latencyMs }))
} finally {
  await client.close()
}
