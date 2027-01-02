export class ConnectorError extends Error {
  constructor(message, status, code = null) {
    super(message)
    this.status = status
    this.code = code
  }
}

export async function jsonRequest(url, init, { fetcher = fetch, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), audit = () => {}, operation, retries = 2 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response
    try {
      response = await fetcher(url, { ...init, signal: AbortSignal.timeout(10_000), redirect: "error", cache: "no-store" })
    } catch {
      audit({ operation, attempt, status: 0 })
      if (attempt === retries) throw new ConnectorError("No se pudo contactar el proveedor", 0)
      await wait(250 * 2 ** attempt)
      continue
    }
    audit({ operation, attempt, status: response.status })
    if (response.ok) {
      try { return await response.json() }
      catch { throw new ConnectorError("Respuesta JSON inválida", 502) }
    }
    if (attempt < retries && [408, 429, 500, 502, 503, 504].includes(response.status)) {
      const raw = response.headers.get("retry-after")
      const seconds = raw && /^\d+$/.test(raw) ? Number(raw) : null
      const delay = seconds !== null ? seconds * 1000
        : raw ? Math.max(0, Date.parse(raw) - Date.now()) : 250 * 2 ** attempt
      if (Number.isFinite(delay) && delay <= 5000) {
        await wait(delay)
        continue
      }
    }
    let code = null
    try { code = await response.json().then((body) => Number.isInteger(body.error?.code) ? body.error.code : null) }
    catch { /* HTTP status is enough when no provider code is available. */ }
    throw new ConnectorError("El proveedor respondió HTTP " + response.status, response.status, code)
  }
}
