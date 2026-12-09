import test from 'node:test'
import assert from 'node:assert/strict'
import { ask, prompt } from './ai.js'

const f = { energy_kwh: 10 }
const reply = (body, ok = true, status = 200) => async (url, init) => ({ ok, status, json: async () => body, url, init })

test('prompt carries the figures and the question', () => {
  const p = prompt(f, 'why?')
  assert.match(p.user, /"energy_kwh":10/); assert.match(p.user, /why\?/)
})
test('groq: key in header, answer parsed', async () => {
  let seen
  const out = await ask('groq', 'K', 'm', f, 'q', async (u, i) => { seen = { u, i }; return reply({ choices: [{ message: { content: 'hi' } }] })(u, i) })
  assert.equal(out, 'hi'); assert.equal(seen.i.headers.authorization, 'Bearer K'); assert.ok(!seen.u.includes('K'))
})
test('gemini: key in header not URL, answer parsed', async () => {
  let seen
  const out = await ask('gemini', 'K', 'gm', f, 'q', async (u, i) => { seen = { u, i }; return reply({ candidates: [{ content: { parts: [{ text: 'yo' }] } }] })(u, i) })
  assert.equal(out, 'yo'); assert.equal(seen.i.headers['x-goog-api-key'], 'K'); assert.ok(!seen.u.includes('K'))
})
test('errors surface', async () => {
  await assert.rejects(ask('groq', 'K', 'm', f, 'q', reply({}, false, 401)), /401/)
  await assert.rejects(ask('gemini', 'K', 'm', f, 'q', reply({})), /no answer/)
})
