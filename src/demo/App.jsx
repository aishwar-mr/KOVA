import { useEffect, useMemo, useState } from 'react'
import Brand from '../Brand.jsx'
import Dashboard from './Dashboard.jsx'
import DataInput from './DataInput.jsx'
import Approvals from './Approvals.jsx'
import Analytics from './Analytics.jsx'
import Esg from './Esg.jsx'
import Machines from './Machines.jsx'
import Lca from './Lca.jsx'
import Process from './Process.jsx'
import Audit from './Audit.jsx'
import Ai from './Ai.jsx'
import { loadLca } from '../lca/loadLca.js'
import { NAV, PERIODS, SHIFTS, USERS } from './config.js'
import { buildData, emptyFilters, parseState } from './logic.js'
import { loadModel } from '../data/model.js'
import Passport, { Consumer } from '../passport/Passport.jsx'
import Tracking from '../track/Tracking.jsx'
import { alerts, record, registry } from '../track/track.js'
import { csvObjects } from '../data/parse.js'
import { request } from '../ai/ai.js'
import { authEmail, authRole, signIn, signOut } from '../auth/auth.js'

const KEY = 'karbon-demo'
const FILTERED = { analytics: Analytics, esg: Esg, machines: Machines, audit: Audit, ai: Ai }
// The role comes from the signed-in account, never from saved browser state.
const load = () => {
  let s
  try { s = parseState(localStorage.getItem(KEY)) } catch { s = parseState(null) }
  return { ...s, role: authRole() }
}
const pageFromHash = () => location.hash.replace('#/', '') || 'dashboard'
const consumerSerial = (page) => (page.startsWith('p/') ? decodeURIComponent(page.slice(2)) : '')
// app/ sits one level below the site root, in dev and on GitHub Pages alike.
const DATA_URL = new URL('../data/', location.href)

export default function App() {
  const [saved, setSaved] = useState(load)
  const [page, setPage] = useState(pageFromHash)
  const [filters, setFilters] = useState(emptyFilters)
  const [model, setModel] = useState(null)
  const [lca, setLca] = useState(null)
  const [failure, setFailure] = useState('')
  const [menu, setMenu] = useState(false)
  const [units, setUnits] = useState([])
  const [now, setNow] = useState(Date.now)
  const [toast, setToast] = useState('')
  const [remote, setRemote] = useState({ approved: [], queue: [] })

  useEffect(() => { fetch(new URL('units.csv', DATA_URL)).then((r) => (r.ok ? r.text() : '')).then((t) => setUnits(t ? csvObjects(t) : []), () => {}) }, [])
  const tags = useMemo(() => registry(units, saved.track, now), [units, saved.track, now])
  const raised = alerts(tags)
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 5000); return () => clearTimeout(timer) }, [toast])

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved))
      setFailure('')
    } catch { setFailure('This browser could not save your changes; they will be lost on reload.') }
  }, [saved])
  useEffect(() => { loadModel(DATA_URL).then(setModel, (e) => setModel({ error: e.message })) }, [])
  useEffect(() => { if (model && !model.error) loadLca(DATA_URL, model).then(setLca, () => setLca({ error: true })) }, [model])

  // The database is the shared ledger: approved readings and the approval queue, refreshed on focus and every 20 s.
  const refresh = () => request({ mode: 'ledger' }).then((r) => setRemote({ approved: r.approved ?? [], queue: (r.queue ?? []).map((e) => ({ ...e, id: `d${e.id}` })) }), () => {})
  useEffect(() => {
    if (!saved.role) return
    refresh()
    const timer = setInterval(refresh, 20000)
    addEventListener('focus', refresh)
    return () => { clearInterval(timer); removeEventListener('focus', refresh) }
  }, [saved.role, page])

  const data = useMemo(() => (model && !model.error ? buildData(model, saved, remote) : null), [model, saved, remote])

  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); setMenu(false); scrollTo(0, 0) }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  const setRole = (role) => setSaved((s) => ({ ...s, role }))
  const leave = () => { signOut(); setRole(null) }
  if (consumerSerial(page)) return <Consumer serial={consumerSerial(page)} base={DATA_URL} />
  if (!saved.role) return <Login onEnter={(role) => { location.hash = '#/dashboard'; setRole(role) }} />

  if (model?.error) return <p className="loading" role="alert">Could not load the data: {model.error}</p>
  if (!data) return <p className="loading" role="status">Loading plant data…</p>

  const groups = NAV[saved.role]
  const items = groups.flatMap(([, list]) => list)
  const [current, title] = items.find(([id]) => id === page.split('/')[0]) ?? items[0]
  const { pending } = data
  const email = authEmail() ?? USERS[saved.role].email
  const user = { ...USERS[saved.role], name: email, short: email.split('@')[0], initials: email.slice(0, 2).toUpperCase(), email }
  const View = FILTERED[current]
  // Approved and imported readings are also saved to the database (admin only; the server checks). Best effort: the demo keeps working offline.
  const save = (rows) => { if (saved.role === 'admin' && rows.length) request({ mode: 'record', rows }).catch(() => setToast('Saved on this device only: the database could not be reached.')) }
  const reset = async () => {
    if (saved.role === 'admin') {
      if (!confirm('Reset the demo? This also clears every entry, approval and import saved in the shared database.')) return
      await request({ mode: 'reset' }).catch((e) => setToast(e.message))
    }
    setSaved((s) => ({ ...s, resolved: {}, added: [], track: [] }))
    refresh()
  }
  const decide = (id, how) => request({ mode: 'decide', id: Number(id.slice(1)), status: how }).then(refresh, (e) => { setToast(e.message); refresh() })
  const resolve = (id, how) => { if (id.startsWith('d')) return decide(id, how); if (how === 'approved') save(data.pending.filter((e) => e.id === id).map((e) => e.row)); setSaved((s) => ({ ...s, resolved: { ...s.resolved, [id]: how } })) }
  const addRows = (rows) => { save(rows); setSaved((s) => ({ ...s, added: [...data.imported, ...rows] })) }
  const submit = (row) => request({ mode: 'submit', row }).then(refresh)
  const act = (tag, type, extra) => {
    const at = extra?.at ?? Date.now()
    const events = record(saved.track, tag, type, at, extra && { lat: extra.lat, lng: extra.lng })
    const after = registry(units, events, at)
    if (alerts(after).length > raised.length) setToast(`${tag.serial} has moved to a new position`)
    setNow(Date.now()) // a device report can be days old; the clock must not go back with it
    setSaved((s) => ({ ...s, track: events }))
  }
  const options = {
    machine: ['Machine', [['', 'All machines'], ...model.machines.map((m) => [m.asset_id, m.name])]],
    shift: ['Shift', [['', 'All shifts'], ...SHIFTS]],
    job: ['Job', [['', 'All jobs'], ...[...new Set([...model.jobs.map((j) => j.job_id), ...data.imported.map((r) => r.job_id).filter(Boolean)])]
      .map((id) => [id, [id, model.jobs.find((j) => j.job_id === id)?.description].filter(Boolean).join(' · ')])]],
    period: ['Period', PERIODS.map((p) => [p, p])],
  }

  return (
    <div className="shell">
      <aside className={menu ? 'rail show' : 'rail'}>
        <Brand href="../" />
        <nav aria-label="Dashboard">
          {groups.map(([group, list]) => (
            <div key={group}>
              <p className="nav-label">{group}</p>
              {list.map(([id, label]) => (
                <a key={id} className="nav-item" href={`#/${id}`} aria-current={id === current ? 'page' : undefined} onClick={() => setMenu(false)}>
                  {label}
                  {id === 'approvals' && pending.length > 0 && <span className="badge">{pending.length}</span>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="rail-foot">
          <div className="user">
            <span className="avatar" aria-hidden="true">{user.initials}</span>
            <div><b>{user.name}</b><small>{user.title}</small></div>
          </div>
          <button className="nav-item" onClick={reset}>Reset demo data</button>
          <button className="nav-item" onClick={leave}>Sign out</button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <button className="menu-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button>
          <h1><small>Sample Mattress Plant</small>{title}</h1>
          {(current === 'dashboard' || View) && (
            <div className="filters">
              {['period', 'machine', 'shift', 'job'].map((key) => {
                const [label, list] = options[key]
                const field = (
                  <label key={key}>{label}
                    <select value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
                      {list.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                  </label>
                )
                return key === 'period' ? field : null
              })}
              <details className="more-filters">
                <summary>{['machine', 'shift', 'job'].some((k) => filters[k]) ? 'More filters (on)' : 'More filters'}</summary>
                <div>{['machine', 'shift', 'job'].map((key) => {
                  const [label, list] = options[key]
                  return (
                    <label key={key}>{label}
                      <select value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
                        {list.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                      </select>
                    </label>
                  )
                })}</div>
              </details>
            </div>
          )}
          {saved.role === 'admin' && raised.length > 0 && <a className="ghost bell" href="#/tracking">{raised.length} movement alert{raised.length === 1 ? '' : 's'}</a>}
        </div>
        <main className={current === 'passport' ? 'content print-qr' : 'content'}>
          {failure && <p className="problem" role="alert">{failure}</p>}
          {current === 'dashboard'
            ? <Dashboard data={data} model={model} filters={filters} role={saved.role} resolve={resolve} lca={lca} />
            : current === 'input'
            ? <DataInput key={saved.role} role={saved.role} data={data} model={model} addRows={addRows} submit={submit} base={DATA_URL} />
            : current === 'approvals'
            ? <Approvals data={data} model={model} resolve={resolve} />
            : current === 'tracking'
            ? <Tracking tags={tags} now={now} act={act} />
            : current === 'lca' || current === 'process' || current === 'passport'
            ? (lca && !lca.error
              ? (current === 'lca' ? <Lca data={data} lca={lca} /> : current === 'passport' ? <Passport data={data} lca={lca} units={units} tags={tags} showConsent={saved.role === 'admin'} serial={page.split('/')[1] && decodeURIComponent(page.split('/')[1])} /> : <Process data={data} lca={lca} model={model} />)
              : <p className="loading" role="status">Loading product data…</p>)
            : View
            ? <View data={data} model={model} filters={filters} lca={lca} />
            : <div className="card empty"><h2>{title}</h2><p>Nothing to show here yet.</p><a className="btn" href="#/dashboard">Back to dashboard</a></div>}
        </main>
        {toast && <p className="toast" role="status">{toast}</p>}
      </div>
    </div>
  )
}

function Login({ onEnter }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { onEnter(await signIn(email, password)) } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <div className="login">
      <div className="login-brand">
        <Brand href="../" />
        <div>
          <p className="kicker">Smart Fibre Recovery System</p>
          <h2>Scan. Trace. Reclaim.</h2>
        </div>
        
      </div>
      <form className="login-form" onSubmit={submit}>
        <div>
          <a className="back" href="../">← Home</a>
          <h1>Sign in to your plant</h1>
          <p className="muted">Use the account your plant admin created for you. Your role (admin, manufacturer or operator) comes with the account.</p>
          <div className="fields" style={{ gridTemplateColumns: '1fr' }}>
            <label>Email <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            <label>Password <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          </div>
          {error && <p className="problem" role="alert">{error}</p>}
          <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
      </form>
    </div>
  )
}
