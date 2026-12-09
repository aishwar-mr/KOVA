import { audit } from '../demo/audit.js'
import { summary } from '../demo/logic.js'
import { accessToken, SUPABASE_URL } from '../auth/auth.js'

const r = (x, d = 1) => (x === null || x === undefined ? null : Number(x.toFixed(d)))

// The only plant data the AI sees: figures already on screen for the chosen period and filters. Pure.
export function facts(rows, model, filters, lm) {
  const a = audit(rows, model, filters, lm)
  const s = summary(rows, model, filters)
  return {
    period: `${a.range.from} to ${a.range.to}`,
    note: 'Synthetic sample data. Benchmarks are invented, not industry figures. Scope 1+2 is the footprint; Scope 3 is separate.',
    energy_kwh: r(a.kwh, 0), scope12_tco2e: r(a.t), above_benchmark_kwh: r(a.excessKwh, 0),
    scope3_tco2e: r(s.s3 ?? null),
    processes: a.processes.map((p) => ({ name: p.name, kwh: r(p.kwh, 0), efficiency_pct: r(p.efficiency, 0), loading_pct: r(p.loading, 0), tco2e: r(p.t) })),
    findings: a.findings.map((f) => f.text),
  }
}

// Calls the backend function (keys and model choice live there). Throws an Error with a plain message.
export async function request(body, fetcher = fetch) {
  let res
  try {
    res = await fetcher(`${SUPABASE_URL}/functions/v1/ai`, { method: 'POST', headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) })
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error('The AI took too long. Try again.')
    throw e
  }
  const j = await res.json().catch(() => ({}))
  if (res.ok) return j
  throw new Error(res.status === 503 ? 'All AI models are unavailable right now.' : res.status === 429 ? 'Hourly limit reached. Try again later.' : j.error ?? 'The AI could not answer.')
}
