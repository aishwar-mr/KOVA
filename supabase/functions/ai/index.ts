// KOVA AI function: summary and ask, with retrieval, three-provider fallback and reflection review.
// Secrets (GROQ_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY) are Supabase secrets. Deploy with --no-verify-jwt: the session is checked below.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { ALLOWED, AllFailed, ASK_SYSTEM, cleanEvent, cleanReadings, context, DEFAULT_MODELS, makeChain, reflect, SUMMARY_SYSTEM } from './core.js'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const keys = { groq: Deno.env.get('GROQ_API_KEY'), gemini: Deno.env.get('GEMINI_API_KEY'), openrouter: Deno.env.get('OPENROUTER_API_KEY') }
const models = { ...DEFAULT_MODELS, groq: Deno.env.get('GROQ_MODEL') ?? DEFAULT_MODELS.groq, gemini: Deno.env.get('GEMINI_MODEL') ?? DEFAULT_MODELS.gemini, openrouter: Deno.env.get('OPENROUTER_MODEL') ?? DEFAULT_MODELS.openrouter }
const CAP = { summary: 3, ask: 2 } // reflection rounds
const PER_HOUR = 30
const PROMPTS = 'v4' // bump when prompts or models change, so cached summaries are rewritten
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

async function embed(text: string, type: 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT'): Promise<number[]> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent`, {
    method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json', 'x-goog-api-key': keys.gemini! },
    body: JSON.stringify({ content: { parts: [{ text }] }, taskType: type, outputDimensionality: 768 }),
  })
  if (!r.ok) throw new Error(`embedding ${r.status}`)
  return (await r.json()).embedding.values
}

// Vector search; if embedding fails, plain full-text search (never another embedding model: vectors must stay comparable).
async function retrieve(query: string) {
  let ids: string[] = []
  try {
    const { data } = await db.rpc('match_chunks', { query_embedding: JSON.stringify(await embed(query, 'RETRIEVAL_QUERY')), match_count: 6 })
    ids = (data ?? []).map((r: { id: string }) => r.id)
  } catch { /* fall through to text search */ }
  if (!ids.length) {
    const { data } = await db.rpc('search_chunks_text', { q: query.slice(0, 300), match_count: 6 })
    ids = (data ?? []).map((r: { id: string }) => r.id)
  }
  if (!ids.length) return []
  const { data } = await db.from('knowledge_chunks').select('id,publisher,source_title,year,locator,quote,summary,url').in('id', ids)
  return ids.map((id) => data!.find((c) => c.id === id)).filter(Boolean)
}

const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405)

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '')
  const { data: u } = await db.auth.getUser(token)
  if (!u?.user) return reply({ error: 'Sign in required' }, 401)
  const { data: profile } = await db.from('profiles').select('role').eq('id', u.user.id).maybeSingle()
  if (!profile) return reply({ error: 'No role for this account' }, 403)

  let body: any
  try { body = await req.json() } catch { return reply({ error: 'Bad request' }, 400) }

  if (body.mode === 'ingest') { // admin loads knowledge passages; embeddings are made here
    if (!ALLOWED.ingest.includes(profile.role)) return reply({ error: 'Admin only' }, 403)
    const list = Array.isArray(body.passages) ? body.passages.slice(0, 200) : []
    let done = 0
    for (const p of list) {
      const vector = await embed(`${p.topic}. ${p.summary} ${p.quote}`, 'RETRIEVAL_DOCUMENT')
      const { error } = await db.from('knowledge_chunks').upsert({
        id: p.id, topic: p.topic, kind: p.kind, source_title: p.source_title, publisher: p.publisher, year: p.year, url: p.url,
        locator: p.locator, quote: p.quote, summary: p.summary, verified: p.verified, embedding: JSON.stringify(vector),
      })
      if (error) return reply({ error: error.message, done }, 500)
      done++
    }
    return reply({ ingested: done })
  }

  if (body.mode === 'event') { // living passport: admin or operator adds one lifecycle event for one mattress
    if (!ALLOWED.event.includes(profile.role)) return reply({ error: 'Not allowed' }, 403)
    const ev = cleanEvent(body.event)
    if (!ev) return reply({ error: 'The event is not valid' }, 400)
    // shortcut: the serial is not checked against units.csv (the form offers only known serials); check it once serials live in the database
    const { data: closed } = await db.from('unit_events').select('id').eq('serial', ev.serial).eq('type', 'recycled').limit(1)
    if (closed?.length) return reply({ error: 'This mattress is recycled; its record is closed.' }, 409)
    const { error } = await db.from('unit_events').insert({ ...ev, created_by: u.user.id })
    return error ? reply({ error: 'Could not save' }, 500) : reply({ saved: 1 })
  }

  if (body.mode === 'record') { // approved readings are saved for the knowledge of the AI; admin only
    if (!ALLOWED.record.includes(profile.role)) return reply({ error: 'Admin only' }, 403)
    const rows = cleanReadings(body.rows)
    if (!rows.length) return reply({ error: 'No valid rows' }, 400)
    const { error } = await db.from('submissions').upsert(rows.map((r) => ({ kind: 'reading', ref: r.ref, payload: r, created_by: u.user.id })), { onConflict: 'kind,ref' })
    return error ? reply({ error: 'Could not save' }, 500) : reply({ saved: rows.length })
  }

  if (body.mode === 'submit') { // operator or admin sends one entry for approval
    if (!ALLOWED.submit.includes(profile.role)) return reply({ error: 'Not allowed' }, 403)
    const [row] = cleanReadings([body.row])
    if (!row) return reply({ error: 'The reading is not valid' }, 400)
    const { data: ex } = await db.from('submissions').select('id,status').eq('kind', 'reading').eq('ref', row.ref).maybeSingle()
    if (ex && ex.status !== 'rejected') return reply({ error: 'This reading was already submitted.' }, 409) // a rejected entry frees its slot
    // An admin is the approver, so their own entry is recorded as approved at once (like an import), not queued.
    const admin = profile.role === 'admin'
    const rec = { kind: 'reading', ref: row.ref, payload: row, status: admin ? 'approved' : 'pending', created_by: u.user.id, submitted_by: admin ? null : (u.user.email ?? '').split('@')[0] }
    const { error } = ex ? await db.from('submissions').update(rec).eq('id', ex.id) : await db.from('submissions').insert(rec)
    if (error) return error.code === '23505' ? reply({ error: 'This reading was already submitted.' }, 409) : reply({ error: 'Could not save' }, 500) // lost the pre-check race on the unique (kind, ref) index
    return reply({ saved: 1 })
  }

  if (body.mode === 'ledger') { // approved readings for everyone; the approval queue for admin; an operator's own entries
    if (!ALLOWED.ledger.includes(profile.role)) return reply({ error: 'Not allowed' }, 403)
    const { data: approved } = await db.from('submissions').select('payload').eq('kind', 'reading').eq('status', 'approved').order('id').limit(2000)
    let queue: any[] = []
    if (profile.role !== 'manufacturer') {
      let q = db.from('submissions').select('id,payload,status,submitted_by,created_at').eq('kind', 'reading').not('submitted_by', 'is', null).order('id', { ascending: false }).limit(200)
      if (profile.role === 'operator') q = q.eq('created_by', u.user.id)
      queue = (await q).data ?? []
    }
    return reply({ approved: (approved ?? []).map((r: any) => r.payload), queue: queue.map((e) => ({ id: e.id, by: e.submitted_by, at: String(e.created_at).slice(0, 16).replace('T', ' '), row: e.payload, status: e.status })) })
  }

  if (body.mode === 'reset') { // shortcut: demo only, wipes every saved reading; remove this mode before real plant data goes in
    if (!ALLOWED.reset.includes(profile.role)) return reply({ error: 'Admin only' }, 403)
    const { error } = await db.from('submissions').delete().eq('kind', 'reading')
    return error ? reply({ error: 'Could not reset' }, 500) : reply({ reset: true })
  }

  if (body.mode === 'decide') {
    if (!ALLOWED.decide.includes(profile.role)) return reply({ error: 'Admin only' }, 403)
    if (!Number.isInteger(body.id) || !['approved', 'rejected'].includes(body.status)) return reply({ error: 'Bad request' }, 400)
    const { data: done } = await db.from('submissions').update({ status: body.status }).eq('id', body.id).eq('status', 'pending').select('id')
    return done?.length ? reply({ decided: body.id }) : reply({ error: 'Already decided or not found' }, 409)
  }

  if (body.mode !== 'summary' && body.mode !== 'ask') return reply({ error: 'Unknown mode' }, 400)
  if (!ALLOWED[body.mode].includes(profile.role)) return reply({ error: 'Not available for operators' }, 403)
  const factsText = JSON.stringify(body.facts ?? null)
  if (!body.facts || factsText.length > 20000) return reply({ error: 'Figures missing or too large' }, 400)
  const question = String(body.question ?? '').trim().slice(0, 500)
  if (body.mode === 'ask' && !question) return reply({ error: 'Question missing' }, 400)

  const hash = await sha(PROMPTS + body.mode + factsText + question)
  if (body.mode === 'summary') {
    const { data: hit } = await db.from('ai_runs').select('answer,chunk_ids,rounds,scores,trail').eq('mode', 'summary').eq('facts_hash', hash).eq('flagged', false)
      .gt('created_at', new Date(Date.now() - 86400000).toISOString()).order('id', { ascending: false }).limit(1).maybeSingle()
    if (hit) {
      const { data: chunks } = await db.from('knowledge_chunks').select('id,publisher,source_title,year,locator,url').in('id', hit.chunk_ids ?? [])
      return reply({ answer: hit.answer, sources: chunks ?? [], cached: true, rounds: hit.rounds, flagged: false })
    }
  }
  const { count } = await db.from('ai_runs').select('id', { count: 'exact', head: true }).eq('user_id', u.user.id).gt('created_at', new Date(Date.now() - 3600000).toISOString())
  if ((count ?? 0) >= PER_HOUR) return reply({ error: 'Hourly limit reached. Try again later.' }, 429)

  // The question alone matches poorly ("which process first?"), so add the process names and the leading finding.
  const names = (body.facts.processes ?? []).slice(0, 4).map((p: { name?: string }) => p.name).filter(Boolean).join(', ')
  const lead = (body.facts.findings ?? []).slice(0, body.mode === 'ask' ? 1 : 4).join(' ')
  const chunks = await retrieve(body.mode === 'ask' ? `${question}. ${names}. ${lead}`.slice(0, 600) : lead || 'energy efficiency motors compressed air')
  const { data: company } = await db.from('company_benchmarks').select('process,metric,value,unit,source')
  const { data: recent } = body.mode === 'ask' ? await db.from('submissions').select('payload').eq('kind', 'reading').order('id', { ascending: false }).limit(20) : { data: null }
  const sourceText = [`PLANT FIGURES: ${factsText}`, recent?.length ? `RECENTLY APPROVED READINGS (from the database, newest first): ${JSON.stringify(recent.map((r: any) => r.payload))}` : '', company?.length ? `PLANT'S OWN BENCHMARKS: ${JSON.stringify(company)}` : '', 'NUMBERED SOURCES:', context(chunks as never[]) || '(none found)'].join('\n')
  const user = body.mode === 'ask' ? `${sourceText}\n\nQUESTION: ${question}` : `${sourceText}\n\nWrite the summary and recommendations now.`

  const chain = makeChain({ keys, models })
  try {
    const out = await reflect(chain, { system: body.mode === 'ask' ? ASK_SYSTEM : SUMMARY_SYSTEM, user, sourceText, cap: CAP[body.mode as 'summary' | 'ask'] })
    await db.from('ai_runs').insert({ user_id: u.user.id, mode: body.mode, facts_hash: hash, question: question || null, answer: out.answer, chunk_ids: chunks.map((c: any) => c.id),
      trail: chain.trail, rounds: out.rounds.length, scores: out.rounds, flagged: out.flagged })
    return reply({ answer: out.answer, sources: chunks, cached: false, rounds: out.rounds.length, flagged: out.flagged, models: [...new Set(chain.trail.filter((t) => t.ok).map((t) => t.provider))] })
  } catch (e) {
    await db.from('ai_runs').insert({ user_id: u.user.id, mode: body.mode, facts_hash: hash, question: question || null, trail: chain.trail, flagged: true })
    if (e instanceof AllFailed) return reply({ error: 'all_models_failed' }, 503)
    return reply({ error: 'Something went wrong' }, 500)
  }
})
