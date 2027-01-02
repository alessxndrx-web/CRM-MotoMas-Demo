import assert from "node:assert/strict"
import { test } from "node:test"
import { createMetaReader } from "../connectors/meta.mjs"
import { createGoogleReader } from "../connectors/google.mjs"
import { prepareConversion } from "../connectors/capi.mjs"
import { performanceMetrics } from "../connectors/metrics.mjs"
import { createSearch } from "../search-gateway/gateway.mjs"

test("Meta only GETs; follows the cursor on Meta and deduplicates pages", async () => {
  const calls = []
  const read = createMetaReader({ token: "test-token", fetcher: async (url, init) => {
    calls.push({ url: url.href, init })
    return Response.json(url.searchParams.has("after") ? { data: [{ id: "A" }, { id: "B" }] } : {
      data: [{ id: "A" }],
      paging: { next: "https://example.invalid/?token=never-follow", cursors: { after: "cursor" } },
    })
  } })
  const result = await read("campaigns", "act_123")
  assert.deepEqual(result.data.map(({ id }) => id), ["A", "B"])
  result.data.pop()
  assert.equal((await read("campaigns", "act_123")).data.length, 2)
  assert.equal(calls.length, 2)
  for (const { url, init } of calls) {
    assert.equal(new URL(url).hostname, "graph.facebook.com")
    assert.ok(!url.includes("test-token"))
    assert.equal(init.method, "GET")
    assert.equal(init.headers.Authorization, "Bearer test-token")
  }
  await assert.rejects(() => read("updateBudget", "act_123"), /no permitida/)
})

test("Meta handles quotas and redacts provider errors", async () => {
  let calls = 0
  const read = createMetaReader({ token: "test", wait: async () => {}, fetcher: async () => {
    calls += 1
    return calls === 1
      ? Response.json({}, { status: 429, headers: { "Retry-After": "0" } })
      : Response.json({ error: { code: 200, message: "token=test" } }, { status: 403 })
  } })
  await assert.rejects(() => read("account", "123"), (error) =>
    error.status === 403 && error.code === 200 && !error.message.includes("token"))
  assert.equal(calls, 2)
  await assert.rejects(() => createMetaReader()("businesses"), /sin credenciales/)
})

test("search uses local fallback and caches source-preserving results", async () => {
  const calls = []
  const search = createSearch({
    searxUrl: "http://127.0.0.1:18888",
    braveKey: "test", reserveBrave: () => true,
    fetcher: async (url) => {
      calls.push(url.hostname)
      if (url.hostname === "api.search.brave.com") return new Response("", { status: 429 })
      return Response.json({ results: [
        { title: "Fuente", url: "https://example.org/a?utm_source=demo#intro" },
        { title: "Duplicada", url: "https://example.org/a" },
        { title: "Inválida", url: "file:///etc/passwd" },
      ] })
    },
  })
  const first = await search({ query: "Mercado Nicaragua" })
  assert.equal(first.provider, "searxng")
  assert.equal(first.fallback, "upstream_429")
  assert.deepEqual(first.results.map(({ url }) => url), ["https://example.org/a"])
  assert.equal((await search({ query: "Mercado Nicaragua" })).cached, true)
  await assert.rejects(() => search({ query: "cliente@example.org" }), /invalid_public_query/)
  assert.equal(calls.length, 2)
})

test("Google queries the official report endpoint and rejects malformed responses", async () => {
  const reader = createGoogleReader({ token: "test-google", fetcher: async (url, init) => {
    assert.ok(url.startsWith("https://searchconsole.googleapis.com/"))
    assert.equal(init.headers.Authorization, "Bearer test-google")
    assert.deepEqual(JSON.parse(init.body).dimensions, ["date", "device", "page"])
    return Response.json({ rows: [] })
  } })
  assert.deepEqual(await reader("search-console", "sc-domain:motomas.info", {
    startDate: "2026-12-01", endDate: "2026-12-31",
  }), { rows: [], mayBeTruncated: false })
  await assert.rejects(() => createGoogleReader()("ga4", "123"), /sin credenciales/)
})

test("SDK serializes a stable conversion ID without transport or customer data", () => {
  const input = { eventName: "Purchase", eventKey: "mm_test_sale_000001", occurredAt: "2026-12-15T14:00:00Z", actionSource: "physical_store" }
  const event = prepareConversion(input)
  assert.deepEqual(event, prepareConversion(input))
  assert.equal(event.event_id, input.eventKey)
  assert.equal(event.event_name, "Purchase")
  assert.equal(event.user_data, undefined)
})

test("commercial metrics preserve missing data and keep revenue distinct from margin", () => {
  const metrics = performanceMetrics({
    spend: 6000, leads: 15, qualified: 5, cohortSales: 2, attributedSales: 2,
    netRevenue: 240000, margin: 36000, conversations: 30,
  })
  assert.equal(metrics.costPerQualifiedLead, 1200)
  assert.equal(metrics.costPerSale, 3000)
  assert.equal(metrics.costPerConversation, 200)
  assert.equal(metrics.roas, 40)
  assert.equal(metrics.marginRoi, 5)
  assert.equal(metrics.contribution, 30000)
  assert.equal(performanceMetrics({ spend: 0, margin: null, leads: 0 }).marginRoi, null)
})
