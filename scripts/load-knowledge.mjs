// Loads supabase/knowledge/passages.json into the database through the admin-only ingest mode.
// Usage: KOVA_EMAIL=priya@sampleplant.example KOVA_PASSWORD=... node scripts/load-knowledge.mjs
import { readFileSync } from 'node:fs'
const URL_ = process.env.SUPABASE_URL ?? 'https://dbslhseyrpmgepinksjq.supabase.co'
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_kWAgnyJk8PhISM_jNQBYAw_moEoNVgM'
const { KOVA_EMAIL: email, KOVA_PASSWORD: password } = process.env
if (!email || !password) { console.error('Set KOVA_EMAIL and KOVA_PASSWORD (the admin account).'); process.exit(1) }
const login = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
const session = await login.json()
if (!session.access_token) { console.error('Sign-in failed:', session.msg ?? session.error_description ?? login.status); process.exit(1) }
const passages = JSON.parse(readFileSync('supabase/knowledge/passages.json', 'utf8')).map(({ source_file, figure_check, ...p }) => p)
const res = await fetch(`${URL_}/functions/v1/ai`, { method: 'POST', headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'ingest', passages }) })
console.log(res.status, await res.text())
