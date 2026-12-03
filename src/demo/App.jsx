import { useEffect, useState } from 'react'
import Brand from '../Brand.jsx'
import Dashboard from './Dashboard.jsx'
import { APPROVALS, FILTERS, NAV, USERS } from './data.js'
import { parseState } from './logic.js'

const KEY = 'karbon-demo'
const load = () => {
  try { return parseState(localStorage.getItem(KEY)) } catch { return parseState(null) }
}
const pageFromHash = () => location.hash.replace('#/', '') || 'dashboard'
const defaultFilters = Object.fromEntries(Object.entries(FILTERS).map(([k, f]) => [k, f.options[0]]))

export default function App() {
  const [saved, setSaved] = useState(load)
  const [page, setPage] = useState(pageFromHash)
  const [filters, setFilters] = useState(defaultFilters)
  const [menu, setMenu] = useState(false)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* private mode: keep in memory */ }
  }, [saved])
  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); setMenu(false); scrollTo(0, 0) }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  const setRole = (role) => setSaved((s) => ({ ...s, role }))
  if (!saved.role) return <Login onEnter={(role) => { location.hash = '#/dashboard'; setRole(role) }} />

  const groups = NAV[saved.role]
  const items = groups.flatMap(([, list]) => list)
  const [current, title] = items.find(([id]) => id === page) ?? items[0]
  const pending = APPROVALS.filter((a) => !saved.resolved[a.id])
  const user = USERS[saved.role]
  const resolve = (id, how) => setSaved((s) => ({ ...s, resolved: { ...s.resolved, [id]: how } }))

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
          <button className="nav-item" onClick={() => setSaved((s) => ({ ...s, resolved: {} }))}>Reset demo data</button>
          <button className="nav-item" onClick={() => setRole(null)}>Sign out</button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <button className="menu-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button>
          <h1><small>Apex Precision Manufacturing</small>{title}</h1>
          {current === 'dashboard' && (
            <div className="filters">
              {Object.entries(FILTERS).map(([key, f]) => (
                <label key={key}>{f.label}
                  <select value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
                    {f.options.map((o) => <option key={o}>{o}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
          <div className="role-switch" role="group" aria-label="Demo: switch role">
            {['admin', 'operator'].map((r) => (
              <button key={r} aria-pressed={saved.role === r} onClick={() => setRole(r)}>{r === 'admin' ? 'Admin' : 'Operator'}</button>
            ))}
          </div>
        </div>
        <main className="content">
          {current === 'dashboard'
            ? <Dashboard filters={filters} role={saved.role} pending={pending} resolve={resolve} />
            : <div className="card empty"><h2>{title}</h2><p>This page is coming in a later build step.</p><a className="btn" href="#/dashboard">Back to dashboard</a></div>}
        </main>
      </div>
    </div>
  )
}

function Login({ onEnter }) {
  const [role, setRole] = useState('admin')
  const roles = [
    ['admin', 'Admin', 'Approve and upload data, view all analytics and reports.'],
    ['operator', 'Production Operator', 'Enter production and machine data for your shift.'],
  ]
  return (
    <div className="login">
      <div className="login-brand">
        <Brand href="../" />
        <div>
          <p className="kicker">Carbon intelligence for manufacturing MSMEs</p>
          <h2>Measure every machine. Report to every standard.</h2>
        </div>
        <p className="muted">Prototype with illustrative figures.</p>
      </div>
      <form className="login-form" onSubmit={(e) => { e.preventDefault(); onEnter(role) }}>
        <div>
          <a className="back" href="../">← Home</a>
          <h1>Sign in to your plant</h1>
          <p className="muted">Select how you'll be working today.</p>
          <fieldset className="roles">
            <legend className="sr">Role</legend>
            {roles.map(([id, name, desc]) => (
              <label key={id} className="role">
                <input type="radio" name="role" checked={role === id} onChange={() => setRole(id)} />
                <b>{name}</b><span>{desc}</span>
              </label>
            ))}
          </fieldset>
          <p className="muted">Demo account: {USERS[role].email}. No password needed.</p>
          <button className="btn">Enter plant</button>
        </div>
      </form>
    </div>
  )
}
