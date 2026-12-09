// Calls the live AI function end to end with sample figures: Summary, then Ask. Prints answers, sources, models and rounds.
// Usage: KOVA_EMAIL=... KOVA_PASSWORD=... node scripts/try-ai.mjs ["your question"]
const URL_ = process.env.SUPABASE_URL ?? 'https://dbslhseyrpmgepinksjq.supabase.co'
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_kWAgnyJk8PhISM_jNQBYAw_moEoNVgM'
const { KOVA_EMAIL: email, KOVA_PASSWORD: password } = process.env
if (!email || !password) { console.error('Set KOVA_EMAIL and KOVA_PASSWORD (admin or manufacturer).'); process.exit(1) }
const login = await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()
if (!login.access_token) { console.error('Sign-in failed:', login.msg ?? login.error_description); process.exit(1) }
const facts = {
  period: '2026-03-01 to 2026-03-31', note: 'Synthetic sample data. Benchmarks are invented. Scope 1+2 is the footprint; Scope 3 is separate.',
  energy_kwh: 52000, scope12_tco2e: 38.2, above_benchmark_kwh: 12000, scope3_tco2e: 251.9,
  processes: [{ name: 'Screw air compressor', kwh: 5200, efficiency_pct: 80, loading_pct: 37, tco2e: 3.5 }, { name: 'Gas-fired thermobond wadding oven', kwh: 41000, efficiency_pct: 82, loading_pct: null, tco2e: 9.2 }],
  findings: ['Screw air compressor is 20% below its sample benchmark efficiency and averages 37% of its rated load while running.', 'Gas-fired thermobond wadding oven is 18% below its sample benchmark efficiency; the excess is about 9,054 kWh.'],
}
const call = async (body) => {
  const t0 = Date.now()
  const r = await fetch(`${URL_}/functions/v1/ai`, { method: 'POST', headers: { authorization: `Bearer ${login.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...body, facts }) })
  const j = await r.json()
  console.log(`\n=== ${body.mode} -> HTTP ${r.status} in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  if (!r.ok) return console.log(j)
  console.log(j.answer, '\n\nmodels:', j.models, '| rounds:', j.rounds, '| flagged:', j.flagged, '| cached:', j.cached)
  console.log('sources:', j.sources.map((s, i) => `[S${i + 1}] ${s.id ?? s.publisher}`).join(', ') || 'none')
}
await call({ mode: 'summary' })
await call({ mode: 'ask', question: process.argv[2] ?? 'Which process should we look at first, and why?' })
await call({ mode: 'ask', question: 'What is the best price for a king size mattress in Mumbai?' }) // not covered: it should say so
