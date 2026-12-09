// Golden-question evaluation of the live AI function.
// Usage: KOVA_EMAIL=... KOVA_PASSWORD=... node scripts/eval-ai.mjs [--first N] [--from N]   (--from N skips the first N questions)
// Each question runs once through Ask (with the writer and reviewer loop). The function allows 30 runs an hour per account,
// so check how many you have used; the script stops cleanly at the limit. Results are also saved to docs/evals/ (private).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { FACTS } from './sample-facts.mjs'
import { score } from './eval-score.mjs'

const URL_ = process.env.SUPABASE_URL ?? 'https://dbslhseyrpmgepinksjq.supabase.co'
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_kWAgnyJk8PhISM_jNQBYAw_moEoNVgM'
const { KOVA_EMAIL: email, KOVA_PASSWORD: password } = process.env
if (!email || !password) { console.error('Set KOVA_EMAIL and KOVA_PASSWORD (admin or manufacturer).'); process.exit(1) }
const login = await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()
if (!login.access_token) { console.error('Sign-in failed:', login.msg ?? login.error_description); process.exit(1) }

const passages = JSON.parse(readFileSync('supabase/knowledge/passages.json', 'utf8'))
let golden = JSON.parse(readFileSync('supabase/knowledge/golden.json', 'utf8'))
const first = process.argv.indexOf('--first')
if (first > 0) golden = golden.slice(0, Number(process.argv[first + 1]))
const from = process.argv.indexOf('--from')
if (from > 0) golden = golden.slice(Number(process.argv[from + 1]))

const rows = []
for (const item of golden) {
  const t0 = Date.now()
  const res = await fetch(`${URL_}/functions/v1/ai`, { method: 'POST', headers: { authorization: `Bearer ${login.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'ask', question: item.q, facts: FACTS }) })
  const j = await res.json()
  if (res.status === 429) { console.log('\nHourly limit reached; stopping. Run again later with fewer questions.'); break }
  const secs = ((Date.now() - t0) / 1000).toFixed(1)
  if (!res.ok) { rows.push({ q: item.q, pass: false, error: `HTTP ${res.status} ${j.error ?? ''}`, secs }); console.log(`FAIL  ${secs}s  ${item.q}\n      ${res.status} ${j.error ?? ''}`); continue }
  const s = score(item, j, passages, FACTS)
  rows.push({ q: item.q, ...s, models: j.models, rounds: j.rounds, secs, answer: j.answer })
  console.log(`${s.pass ? 'PASS' : 'FAIL'}  ${secs}s  ${(j.models ?? []).join('+')}  ${item.q}${s.pass ? '' : '\n      failed: ' + Object.entries(s.checks).filter(([, v]) => !v).map(([k]) => k).join(', ')}`)
}
const passed = rows.filter((r) => r.pass).length
console.log(`\n${passed} of ${rows.length} passed`)
mkdirSync('docs/evals', { recursive: true })
writeFileSync(`docs/evals/${new Date().toISOString().slice(0, 16).replace(':', '-')}.json`, JSON.stringify(rows, null, 1))
