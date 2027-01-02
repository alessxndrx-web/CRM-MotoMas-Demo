export async function searchPublicMarket(input, { port = 17861, fetcher = fetch } = {}) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Puerto local inválido")
  const result = await fetcher("http://127.0.0.1:" + port + "/search", {
    method: "POST",
    body: JSON.stringify(input),
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(22_000),
  })
  if (!result.ok) throw new Error("Gateway HTTP " + result.status)
  return result.json()
}
