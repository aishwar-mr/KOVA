// Real sign-in against Supabase Auth over plain fetch. The publishable key is meant to be public.
export const SUPABASE_URL = 'https://dbslhseyrpmgepinksjq.supabase.co'
export const PUBLISHABLE_KEY = 'sb_publishable_kWAgnyJk8PhISM_jNQBYAw_moEoNVgM'
const KEY = PUBLISHABLE_KEY
const STORE = 'kova-auth'

const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) } catch { return null } }
export const authRole = () => read()?.role ?? null
export const authEmail = () => read()?.email ?? null
export const signOut = () => localStorage.removeItem(STORE)

const token = async (grant, body) => {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) throw new Error(r.status === 400 ? 'Email or password is not right.' : 'Sign-in is unavailable. Try again in a moment.')
  return j
}

export async function signIn(email, password) {
  const t = await token('password', { email: email.trim(), password })
  const r = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=role`, { headers: { apikey: KEY, authorization: `Bearer ${t.access_token}` } })
  const role = (await r.json().catch(() => []))[0]?.role
  if (!role) throw new Error('This account has no role yet. Ask the admin.')
  localStorage.setItem(STORE, JSON.stringify({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, email: t.user?.email ?? email, role }))
  return role
}

// A valid access token, refreshed when under a minute from expiry. Signs out if the refresh fails.
export async function accessToken() {
  const s = read()
  if (!s) throw new Error('Sign in required')
  if (s.expires_at * 1000 - Date.now() > 60000) return s.access_token
  try {
    const t = await token('refresh_token', { refresh_token: s.refresh_token })
    localStorage.setItem(STORE, JSON.stringify({ ...s, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at }))
    return t.access_token
  } catch { signOut(); throw new Error('Your session ended. Sign in again.') }
}
