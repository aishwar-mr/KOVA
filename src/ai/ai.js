import { audit } from '../demo/audit.js'
import { summary } from '../demo/logic.js'

export const PROVIDERS = {
  gemini: { label: 'Google Gemini', model: 'gemini-2.0-flash' },
  groq: { label: 'Groq', model: 'llama-3.3-70b-versatile' },
}

const r = (x, d = 1) => (x === null || x === undefined ? null : Number(x.toFixed(d)))

// The only data the AI sees: figures already on screen for the chosen period and filters. Pure.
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

export const prompt = (f, question) => ({
  system: 'You advise the energy and quality team of an Indian mattress plant. Answer only from the JSON figures given. If they do not answer the question, say so. Be short and plain. Findings are possible causes, not verified.',
  user: `Plant figures:\n${JSON.stringify(f)}\n\nQuestion: ${question}`,
})

// Calls the provider straight from the browser with the user's own key. The key is never stored or logged.
export async function ask(provider, key, model, f, question, fetcher = fetch) {
  const p = prompt(f, question)
  const res = provider === 'groq'
    ? await fetcher('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: p.system }, { role: 'user', content: p.user }] }),
    })
    : await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: p.system }] }, contents: [{ role: 'user', parts: [{ text: p.user }] }] }),
    })
  if (!res.ok) throw new Error(`${PROVIDERS[provider].label} returned ${res.status}. Check the key and model name.`)
  const j = await res.json()
  const text = provider === 'groq' ? j.choices?.[0]?.message?.content : j.candidates?.[0]?.content?.parts?.map((x) => x.text).join('')
  if (!text) throw new Error('The AI returned no answer.')
  return text
}
