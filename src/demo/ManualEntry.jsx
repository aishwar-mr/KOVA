import { useState } from 'react'
import { gaps } from '../data/iot.js'
import { validate } from '../data/schema.js'
import { SHIFTS, USERS } from './config.js'
import { describe, estimate } from './entries.js'

export default function ManualEntry({ role, data, model, submit }) {
  const missing = gaps(data.taken, model.machines)
  const latest = data.rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  const blank = (gap) => ({
    asset_id: gap?.machine.asset_id ?? model.machines[0].asset_id, activity_type: gap?.machine.activity_type ?? model.machines[0].activity_type,
    date: gap?.date ?? latest, shift: gap?.shift ?? 'B', job_id: '', quantity: '', output_qty: '', run_hours: '', ref: '',
  })
  const [form, setForm] = useState(() => blank(missing[0]))
  const [tried, setTried] = useState(false)
  const [status, setStatus] = useState('')

  const machine = model.machines.find((m) => m.asset_id === form.asset_id)
  const factor = model.factors.find((f) => f.activity_type === form.activity_type)
  const checked = validate([{ ...form, unit: factor.unit }], { ...model, existing: data.taken, channel: 'manual' })
  const [row] = checked.rows
  const guess = estimate({ ...form, quantity: Number(form.quantity), output_qty: Number(form.output_qty) }, model)

  const set = (key) => (e) => {
    const value = e.target.value
    const next = { ...form, [key]: value }
    if (key === 'asset_id') next.activity_type = model.machines.find((m) => m.asset_id === value)?.activity_type ?? 'lpg'
    setForm(next)
    setStatus('')
  }
  const onSubmit = (e) => {
    e.preventDefault()
    setTried(true)
    if (!row) return
    submit(row).then(() => {
      setForm({ ...form, quantity: '', output_qty: '', run_hours: '', ref: '' })
      setTried(false)
      setStatus(role === 'admin' ? 'Added to the plant readings.' : 'Submitted for approval.')
    }, (err) => setStatus(err.message))
  }
  const field = (key, label, props) => <label>{label}<input value={form[key]} onChange={set(key)} {...props} /></label>
  const select = (key, label, options) => (
    <label>{label}<select value={form[key]} onChange={set(key)}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
  )
  const mine = data.entries.filter((e) => e.by === USERS[role].short || e.id.startsWith('d')).reverse() // database entries are already limited to this account

  return (
    <>
      {missing.length > 0 && (
        <p className="note">{missing.length} machine shifts have no reading this month.{' '}
          <button className="link" type="button" onClick={() => { setForm(blank(missing[0])); setTried(false) }}>
            Fill the first: {missing[0].machine.name}, {missing[0].date}, shift {missing[0].shift}
          </button>
        </p>
      )}
      <div className="two">
        <form className="card stack" onSubmit={onSubmit} noValidate>
          <h2>Manual entry</h2>
          <div className="fields">
            {select('asset_id', 'Machine', [...model.machines.map((m) => [m.asset_id, m.name]), ['PLANT', 'Plant-level (bills, freight, commute)']])}
            {!machine && select('activity_type', 'Activity', model.factors.map((f) => [f.activity_type, f.label]))}
            {field('date', 'Date', { type: 'date', required: true })}
            {select('shift', 'Shift', machine ? SHIFTS : [['', 'Not applicable'], ...SHIFTS])}
            {select('job_id', 'Job / batch', [['', 'None'], ...model.jobs.map((j) => [j.job_id, `${j.job_id} · ${j.description}`])])}
            {field('quantity', `Quantity (${factor.unit})`, { type: 'number', min: 0, step: 'any', inputMode: 'decimal', required: true })}
            {machine && field('output_qty', `Output (${machine.output_unit})`, { type: 'number', min: 0, step: 'any', inputMode: 'decimal' })}
            {machine && field('run_hours', 'Run hours', { type: 'number', min: 0, max: 24, step: 'any', inputMode: 'decimal' })}
            {field('ref', 'Bill or meter reference (optional)', { maxLength: 100 })}
          </div>
          {tried && !row && <p className="problem" role="alert">{checked.errors[0].message}</p>}
          <div className="row"><button className="btn">{role === 'admin' ? 'Add reading' : 'Submit for approval'}</button></div>
          <p className="status" role="status">{status}</p>
        </form>
        <section className="card stack" aria-live="polite">
          <h2>Live estimate</h2>
          <div className="readout">
            <small>Estimated footprint</small>
            <p><span data-testid="estimate">{guess.tonnes.toFixed(2)}</span> tCO₂e</p>
            <small>{Number(form.quantity) || 0} {factor.unit} × {factor.kgco2e_per_unit} kgCO₂e/{factor.unit} · Scope {factor.scope}</small>
          </div>
          {machine && (
            <table><tbody>
              <tr><th scope="row">Energy per output</th><td /><td>{guess.perUnit === null ? '–' : `${guess.perUnit.toFixed(2)} ${factor.unit}/${machine.output_unit}`}</td></tr>
              <tr><th scope="row">Benchmark</th><td /><td>{machine.benchmark_per_unit} {factor.unit}/{machine.output_unit}</td></tr>
              <tr><th scope="row">Efficiency</th><td /><td>{guess.efficiency === null ? '–' : `${guess.efficiency}%`}</td></tr>
            </tbody></table>
          )}
          {guess.efficiency !== null && (guess.efficiency < 50 || guess.efficiency > 120) && (
            <p className="problem">This is far from the benchmark. Check the quantity and output before submitting.</p>
          )}
        </section>
      </div>
      {mine.length > 0 && (
        <section className="card">
          <h2>My submissions</h2>
          <ul className="history">
            {mine.map((e) => <li key={e.id}><span>{describe(e.row, model)}<small>{e.row.date}{e.row.shift && ` · shift ${e.row.shift}`}</small></span><b className={`state ${e.status}`}>{e.status}</b></li>)}
          </ul>
        </section>
      )}
    </>
  )
}
