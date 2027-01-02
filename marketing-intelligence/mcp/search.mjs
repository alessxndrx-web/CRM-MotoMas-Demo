import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"

const base = "http://127.0.0.1:" + (process.env.MI_GATEWAY_PORT ?? 17861)
const server = new McpServer({ name: "motomas-search", version: "1.0.0" })
server.registerTool("motomas_public_search", {
  description: "Busca información pública de mercado. No incluyas datos identificables de clientes, credenciales ni documentos privados.",
  inputSchema: {
    query: z.string().min(3).max(180),
    provider: z.enum(["auto", "searxng", "brave"]).optional(),
  },
}, async (input) => {
  try {
    const response = await fetch(base + "/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(22_000),
    })
    return { content: [{ type: "text", text: await response.text() }], isError: !response.ok }
  } catch {
    return { content: [{ type: "text", text: "Gateway local inaccesible." }], isError: true }
  }
})
await server.connect(new StdioServerTransport())
