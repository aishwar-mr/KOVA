import test from 'node:test'
import assert from 'node:assert/strict'

const store = {}
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v }, removeItem: (k) => { delete store[k] } }
const { request } = await import('./ai.js')
const { signOut } = await import('../auth/auth.js')
const session = (expires_at) => localStorage.setItem('kova-auth', JSON.stringify({ access_token: 'T', refresh_token: 'R', expires_at, email: 'a@b', role: 'admin' }))
const answer = (status, body) => async () => ({ ok: status < 300, status, json: async () => body })

test('sends the signed-in token and returns the answer', async () => {
  session(Date.now() / 1000 + 3600)
  let seen
  const out = await request({ mode: 'ask' }, async (u, i) => { seen = { u, i }; return answer(200, { answer: 'hi' })() })
  assert.equal(out.answer, 'hi'); assert.equal(seen.i.headers.authorization, 'Bearer T'); assert.match(seen.u, /functions\/v1\/ai$/)
})
test('plain messages for 503, 429 and other errors', async () => {
  session(Date.now() / 1000 + 3600)
  await assert.rejects(request({}, answer(503, { error: 'all_models_failed' })), /unavailable/)
  await assert.rejects(request({}, answer(429, {})), /Hourly limit/)
  await assert.rejects(request({}, answer(403, { error: 'Not available for operators' })), /operators/)
})
test('no session: refuses before calling the network', async () => {
  signOut()
  await assert.rejects(request({}, async () => { throw new Error('should not be called') }), /Sign in required/)
})
