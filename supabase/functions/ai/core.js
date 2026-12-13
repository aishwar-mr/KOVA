// Pure logic for the AI function (no Deno or Supabase imports) so Node tests can run it.
// Providers are tried in order; a failing provider is skipped for a while (circuit breaker).

export const ORDER = ['groq', 'gemini', 'openrouter']
export const DEFAULT_MODELS = {
  groq: 'openai/gpt-oss-120b', // model names retire: override with the GROQ_MODEL / GEMINI_MODEL / OPENROUTER_MODEL secrets, no redeploy of code needed
  gemini: 'gemini-3.5-flash-lite', // the bigger Gemini models were overloaded (503) when tested; this one answers in about a second
  openrouter: 'meta-llama/llama-3.3-70b-instruct',
}
const TIMEOUT_MS = 15000
const SKIP_MS = 60000

export class AllFailed extends Error {}

// Which roles may call each mode. Mirrors the checks in index.ts; ledger is readable by all three roles.
export const ALLOWED = { event: ['admin'], record: ['admin'], submit: ['operator', 'admin'], ledger: ['admin', 'manufacturer', 'operator'], decide: ['admin'], reset: ['admin'], ingest: ['admin'], summary: ['admin', 'manufacturer'], ask: ['admin', 'manufacturer'] }

const URLS = { groq: 'https://api.groq.com/openai/v1/chat/completions', openrouter: 'https://openrouter.ai/api/v1/chat/completions' }

// One model call. messages: [{role:'system'|'user', content}]. Returns text; throws on any failure.
export async function callProvider(name, key, model, messages, fetcher = fetch) {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let res
  if (name === 'gemini') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n')
    res = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: messages.filter((m) => m.role !== 'system').map((m) => ({ role: 'user', parts: [{ text: m.content }] })) }),
    })
  } else {
    res = await fetcher(URLS[name], {
      method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages }),
    })
  }
  if (!res.ok) { const e = new Error(`${name} returned ${res.status}`); e.status = res.status; throw e }
  const j = await res.json()
  const text = name === 'gemini' ? j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') : j.choices?.[0]?.message?.content
  if (!text) throw new Error(`${name} returned no text`)
  return text
}

// Circuit-breaker state, module-level so it survives across requests on a warm isolate.
export const breaker = {}

// Chain of providers with retry-once and a circuit breaker. keys/models: {groq, gemini, openrouter}.
export function makeChain({ keys, models = DEFAULT_MODELS, fetcher = fetch, now = Date.now, order = ORDER }) {
  const state = breaker
  for (const n of order) if (!state[n]) state[n] = { fails: 0, until: 0 }
  const trail = []
  const available = () => order.filter((n) => keys[n] && state[n].until <= now())
  // exclude: a provider to avoid (the critic should differ from the writer) when another is available
  async function call(messages, { exclude } = {}) {
    const pool = available()
    const list = exclude && pool.some((n) => n !== exclude) ? pool.filter((n) => n !== exclude) : pool
    for (const name of list) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const t0 = now()
        try {
          const text = await callProvider(name, keys[name], models[name] ?? DEFAULT_MODELS[name], messages, fetcher)
          state[name].fails = 0
          trail.push({ provider: name, ok: true, ms: now() - t0 })
          return { text, provider: name }
        } catch (e) {
          trail.push({ provider: name, ok: false, ms: now() - t0, error: String(e.message ?? e).slice(0, 120) })
          if (e.status && e.status < 500 && e.status !== 429) break // 4xx is permanent: go to the next provider (a timeout has no status, so it stays retryable)
        }
      }
      if (++state[name].fails >= 1) state[name].until = now() + SKIP_MS // both tries failed
    }
    throw new AllFailed('every model failed')
  }
  return { call, trail }
}

// Some models write 【S1】 or (S1); the page and the checks expect [S1].
export const normalizeCitations = (t) => t
  .replace(/[【\[(]\s*(S\d+(?:\s*[,;]\s*S?\d+)*)\s*[】\])]/g, (_, list) => list.split(/[,;]/).map((x) => `[S${x.trim().replace(/^S/, '')}]`).join('')) // [S2, S3] -> [S2][S3]

const numbersIn = (s) => [...String(s).matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ''))).filter(Number.isFinite)

// Every figure the answer quotes (3+ digits or a decimal) must be within 1% of a figure in the sources.
export function unsupportedNumbers(answer, sourceText) {
  const known = numbersIn(sourceText)
  return numbersIn(answer.replace(/\d{4}-\d{2}-\d{2}/g, '')).filter((n) => (n >= 100 || !Number.isInteger(n)) && n !== 0
    && !known.some((k) => Math.abs(k - n) <= Math.abs(k) * 0.01))
}

export const context = (chunks) => chunks.map((c, i) => `[S${i + 1}] ${c.publisher}, ${c.source_title} (${c.year}), ${c.locator}: "${c.quote}" -- ${c.summary}`).join('\n')

const RULES = 'Use only the plant figures and the numbered sources given. Cite a numbered source as [S1] only for a claim it actually supports, and cite only sources you used. The plant figures are not numbered sources: refer to them as "the plant figures", never as [S#]. Never invent a number or a benchmark, and do no arithmetic of your own: state a percentage or rate from a source next to the plant figure it applies to (for example "about 9% of the 5,200 kWh the compressor used [S1]") and leave the product to the reader, because calculated figures cannot be checked. If the inputs do not cover the question or a point, say so plainly and cite nothing for it. Benchmarks in the plant figures are invented samples; the numbered sources are the only real references. Findings are possible causes, not verified. Phrase every cause as something to check (for example set points, idle running, leaks, oversizing), take it from the findings or the sources, and never restate a finding as its own cause. Never state a fact about the plant that is not in the plant figures (equipment you were not told about, how it is operated, what is installed), and never recommend equipment, retrofits or projects that appear in neither the findings nor the sources. Rank actions by the kWh at stake given in the figures.'

export const SUMMARY_SYSTEM = `You write the energy and carbon feedback for the period in the plant figures, for the manager of an Indian mattress plant. ${RULES} Write 250 to 350 words: one short overview paragraph of the period, then 3 to 5 numbered recommendations ordered by size of saving. Each recommendation: what the figures show, the likely cause, the action, who should do it (operator, maintenance, manufacturer or admin), and the kWh and tCO2e at stake when the figures give them. Plain language, no padding.`
export const ASK_SYSTEM = `You answer questions from a plant manager about the plant's energy, carbon and compliance. ${RULES} Keep it under 200 words, practical, and end with the sources you used.`
const CRITIC_SYSTEM = 'You are a strict reviewer. Score the draft against the plant figures and numbered sources. Reply with JSON only: {"groundedness":1-5,"numbers":1-5,"usefulness":1-5,"issues":["short issue", ...]}. groundedness: every claim backed by the figures or a cited source. numbers: every figure appears in the inputs (score 5 if the draft has no figures). usefulness: specific, actionable, right length. A draft that honestly says the inputs do not cover the question, without inventing anything, deserves 5 on all three. Penalise [S#] labels attached to plant figures, and citations of sources the draft does not use. Give groundedness 2 or lower to any claim about the plant, its equipment or how it is run that is not in the plant figures, and to any recommended retrofit or equipment that appears in neither the findings nor the sources.'

const parseScores = (t) => {
  try {
    const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))
    const s = ['groundedness', 'numbers', 'usefulness'].map((k) => Number(j[k]))
    return s.every((x) => x >= 1 && x <= 5) ? { groundedness: s[0], numbers: s[1], usefulness: s[2], issues: Array.isArray(j.issues) ? j.issues.slice(0, 5) : [] } : null
  } catch { return null }
}

// Write, then review with a different model, then revise. Stops at min score >= 4 with clean numbers, or at the cap.
export async function reflect(chain, { system, user, sourceText, cap, threshold = 4, deadlineMs = 100000 }) {
  const start = Date.now()
  let { text: draft, provider: writer } = await chain.call([{ role: 'system', content: system }, { role: 'user', content: user }])
  draft = normalizeCitations(draft)
  const rounds = []
  let lastMin = 0
  for (let r = 0; r < cap; r++) {
    if (Date.now() - start > deadlineMs) return { answer: draft, rounds, flagged: true } // out of time: return the best draft so far
    const bad = unsupportedNumbers(draft, sourceText)
    let scores = null
    try {
      const review = await chain.call([{ role: 'system', content: CRITIC_SYSTEM }, { role: 'user', content: `${user}\n\nDRAFT:\n${draft}` }], { exclude: writer })
      scores = parseScores(review.text)
    } catch (e) { if (e instanceof AllFailed) break; throw e }
    const min = lastMin = scores ? Math.min(scores.groundedness, scores.numbers, scores.usefulness) : 0
    rounds.push({ round: r + 1, ...(scores ?? { groundedness: 0, numbers: 0, usefulness: 0, issues: ['reviewer reply could not be read'] }), unsupported: bad })
    if (min >= threshold && !bad.length) return { answer: draft, rounds, flagged: false }
    const issues = [...(scores?.issues ?? []), ...(bad.length ? [`These figures are not in the inputs: ${bad.join(', ')}. Remove or correct them.`] : [])]
    try {
      draft = normalizeCitations((await chain.call([{ role: 'system', content: system }, { role: 'user', content: `${user}\n\nYOUR PREVIOUS DRAFT:\n${draft}\n\nREVIEWER ISSUES:\n- ${issues.join('\n- ') || 'improve quality'}\n\nWrite the improved version only.` }])).text)
    } catch (e) { if (e instanceof AllFailed) break; throw e }
  }
  return { answer: draft, rounds, flagged: lastMin < threshold || unsupportedNumbers(draft, sourceText).length > 0 }
}

const FIELDS = ['date', 'shift', 'asset_id', 'job_id', 'activity_type', 'unit', 'source']
const NUMS = ['quantity', 'output_qty', 'run_hours']
// Trust boundary for rows sent by the browser: keep known fields only, check types, give each a stable reference.
export function cleanReadings(rows, max = 200) {
  if (!Array.isArray(rows)) return []
  const out = []
  for (const r of rows.slice(0, max)) {
    if (!r || typeof r !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !r.asset_id || !r.activity_type) continue
    const q = Number(r.quantity)
    if (!Number.isFinite(q) || q < 0) continue
    const row = { quantity: q }
    for (const k of FIELDS) if (r[k] !== undefined && r[k] !== null && r[k] !== '') row[k] = String(r[k]).slice(0, 60)
    for (const k of NUMS.slice(1)) if (Number.isFinite(Number(r[k])) && r[k] !== '' && r[k] !== null && Number(r[k]) >= 0) row[k] = Number(r[k])
    row.ref = String(r.ref ?? [row.date, row.shift, row.asset_id, row.job_id, row.activity_type, q].join('|')).slice(0, 120)
    out.push(row)
  }
  return out
}

export const EVENT_TYPES = ['sold', 'repaired', 'part_replaced', 'owner_changed', 'collected', 'recycled']
// Trust boundary for one lifecycle event: known type, a real past date, a short note. Returns null if invalid.
export function cleanEvent(e, today = new Date().toISOString().slice(0, 10)) {
  if (!e || typeof e !== 'object' || !EVENT_TYPES.includes(e.type)) return null
  const serial = String(e.serial ?? '').trim()
  const at = String(e.at ?? '')
  if (!/^[A-Z0-9-]{3,40}$/.test(serial) || !/^\d{4}-\d{2}-\d{2}$/.test(at)) return null
  const d = new Date(`${at}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== at || at > today || at < '2020-01-01') return null // also rejects 2025-02-30
  return { serial, type: e.type, at, note: String(e.note ?? '').trim().slice(0, 200) || null }
}
