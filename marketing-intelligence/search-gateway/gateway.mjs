import { performance } from "node:perf_hooks"

export class SearchError extends Error {
  constructor(code, status) {
    super(code)
    this.status = status
  }
}

export function publicQuery(input) {
  const query = typeof input === "string" ? input.trim().replace(/\s+/g, " ") : ""
  if (query.length < 3 || query.length > 180 || /@|https?:|\b\d[\d ().+-]{6,}\d\b/i.test(query)) {
    throw new SearchError("invalid_public_query", 400)
  }
  return query
}

export function createSearch({ fetcher = fetch, searxUrl, braveKey, reserveBrave = () => false, now = Date.now } = {}) {
  const cache = new Map()
  let window = { at: 0, count: 0 }

  async function provider(name, query) {
    const url = name === "brave"
      ? new URL("https://api.search.brave.com/res/v1/web/search")
      : new URL("/search", searxUrl)
    url.searchParams.set("q", query)
    if (name === "brave") {
      url.searchParams.set("count", "8")
      url.searchParams.set("search_lang", "es")
    } else {
      url.searchParams.set("format", "json")
      url.searchParams.set("language", "es")
    }
    const headers = name === "brave" ? { "X-Subscription-Token": braveKey } : {}
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(9000), redirect: "error" })
    if (!response.ok) throw new SearchError("upstream_" + response.status, response.status)
    const body = await response.json()
    const rows = name === "brave" ? body.web?.results : body.results
    if (!Array.isArray(rows)) throw new SearchError("invalid_provider_response", 502)
    if (rows.length === 0 && body.unresponsive_engines?.length) throw new SearchError("engines_unavailable", 503)
    const dedup = new Map()
    for (const row of rows) {
      try {
        const source = new URL(row.url)
        if (!["https:", "http:"].includes(source.protocol) || source.username || source.password) continue
        source.hash = ""
        for (const name of Array.from(source.searchParams.keys())) {
          if (name.startsWith("utm_") || ["fbclid", "gclid"].includes(name)) source.searchParams.delete(name)
        }
        source.searchParams.sort()
        if (dedup.has(source.href)) continue
        dedup.set(source.href, {
          url: source.href,
          title: String(row.title ?? "").slice(0, 240),
          excerpt: String(row.description ?? row.content ?? "").slice(0, 700),
          publishedAt: typeof row.page_age === "string" ? row.page_age : null,
        })
        if (dedup.size >= 8) break
      } catch {
        // Some engines return relative paths or malformed links.
      }
    }
    return [...dedup.values()]
  }

  return async function search({ query: input, provider: choice = "auto" } = {}) {
    const query = publicQuery(input)
    if (!["auto", "brave", "searxng"].includes(choice)) throw new SearchError("invalid_provider", 400)
    const at = now()
    const key = JSON.stringify([choice, query])
    const hit = cache.get(key)
    if (hit && at - hit.at < 120_000) return { ...hit.result, cached: true }
    if (at - window.at >= 60_000) window = { at, count: 0 }
    if (window.count >= 12) throw new SearchError("query_rate_limit", 429)
    window.count += 1

    const start = performance.now()
    let fallback = null
    let name = choice === "searxng" ? "searxng" : "brave"
    let rows
    if (name === "brave") {
      if (!braveKey || !reserveBrave()) fallback = "brave_disabled_or_budget"
      else {
        try { rows = await provider(name, query) }
        catch (error) { fallback = error instanceof SearchError ? error.message : "brave_unavailable" }
      }
      if (choice === "brave" && fallback) throw new SearchError(fallback, 503)
      if (fallback) name = "searxng"
    }
    if (name === "searxng") {
      try { rows = await provider(name, query) }
      catch { throw new SearchError("searxng_unavailable", 503) }
    }
    const result = {
      provider: name,
      fallback,
      retrievedAt: new Date(at).toISOString(),
      latencyMs: Math.round(performance.now() - start),
      cached: false,
      results: rows,
    }
    cache.delete(key)
    if (cache.size >= 128) cache.delete(cache.keys().next().value)
    cache.set(key, { at, result })
    return result
  }
}
