import { useState } from 'react'
import ManualEntry from './ManualEntry.jsx'
import { fromMessage, simulate } from '../data/iot.js'
import { readUpload } from '../data/upload.js'
import { COLUMNS, fromMatrix, validate } from '../data/schema.js'

export default function DataInput({ role, data, model, addRows, submit, base }) {
  const admin = role === 'admin'
  const [tab, setTab] = useState(admin ? 'file' : 'manual')
  const [result, setResult] = useState(null)
  const [json, setJson] = useState('')
  const [status, setStatus] = useState('')

  const check = (input, channel) => {
    const checked = validate(input, { ...model, existing: data.taken, channel })
    if (!input.length) throw new Error('No data rows found')
    setResult(checked)
  }
  const attempt = async (work) => {
    setResult(null)
    setStatus('')
    try { await work() } catch (e) { setStatus(`Could not read this input: ${e.message}`) }
  }
  const onFile = (e) => {
    const file = e.target.files[0]
    e.target.value = '' // allow picking the same file again
    if (file) attempt(async () => { setStatus('Reading file…'); const rows = fromMatrix(await readUpload(file)); setStatus(''); check(rows, 'manual') })
  }
  const onMessages = () => attempt(() => {
    const parsed = JSON.parse(json)
    check((Array.isArray(parsed) ? parsed : [parsed]).map(fromMessage), 'iot')
  })
  const onSimulate = () => attempt(() => {
    const messages = simulate(data.taken, model.machines)
    if (!messages.length) return setStatus('No machine shifts are missing in the latest month.')
    setJson(JSON.stringify(messages, null, 1))
    check(messages.map(fromMessage), 'iot')
  })
  const confirm = () => {
    addRows(result.rows)
    setStatus(`Imported ${result.rows.length} rows. The dashboard now includes them.`)
    setResult(null)
    setJson('')
  }
  const count = (source) => data.imported.filter((r) => r.source === source).length

  if (!admin) return <ManualEntry role={role} data={data} model={model} submit={submit} />

  return (
    <>
      <div className="tabs" role="group" aria-label="Data channel">
        {[['file', 'Upload file'], ['iot', 'Sensor feed'], ['manual', 'Manual entry']].map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => { setTab(id); setResult(null); setStatus('') }}>{label}</button>
        ))}
      </div>

      {tab === 'manual' ? <ManualEntry role={role} data={data} model={model} submit={submit} />
      : tab === 'file' ? (
        <section className="card stack">
          <h2>Upload CSV, Excel or PDF</h2>
          <p className="muted">One row per reading. Columns: {COLUMNS.join(', ')}. PDFs must contain a text table with these headers; scanned bills are not supported yet. Files stay in your browser.</p>
          <label className="drop">Choose a file<input type="file" accept=".csv,.xlsx,.pdf" onChange={onFile} /></label>
          <p className="muted">Download: {['template.csv', 'example.csv', 'example.xlsx', 'example.pdf'].map((f) => <a key={f} className="link" href={new URL(`upload-examples/${f}`, base).href} download>{f} </a>)}</p>
        </section>
      ) : (
        <section className="card stack">
          <h2>Sensor and IoT readings</h2>
          <p className="muted">Not connected to live devices: GitHub Pages cannot receive them. Paste device messages (JSON), or simulate readings for the shifts missing this month.</p>
          <label className="stack">Device messages
            <textarea rows="9" value={json} onChange={(e) => { setJson(e.target.value); setResult(null) }}
              placeholder={'{"device_id":"EM-07","asset_id":"CNC-01","timestamp":"2026-03-29T06:00:00+05:30",\n "activity_type":"electricity","value":231.4,"unit":"kWh","output_qty":33,"run_hours":7.2}'} />
          </label>
          <div className="row">
            <button className="btn" onClick={onMessages} disabled={!json.trim()}>Check messages</button>
            <button className="ghost" onClick={onSimulate}>Simulate missing readings</button>
          </div>
        </section>
      )}

      <p className="status" role="status">{status}</p>

      {result && (
        <section className="card stack" aria-live="polite">
          <h2>{result.rows.length} valid rows, {result.errors.length} with problems</h2>
          {result.errors.length > 0 && (
            <>
              <p className="problem">Nothing is imported until every row is valid.</p>
              <ul className="errors">{result.errors.slice(0, 10).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>
            </>
          )}
          {result.rows.length > 0 && (
            <div className="scroll"><table>
              <thead><tr>{COLUMNS.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>{result.rows.slice(0, 5).map((r, i) => <tr key={i}>{COLUMNS.map((c) => <td key={c}>{r[c]}</td>)}</tr>)}</tbody>
            </table></div>
          )}
          <div className="row"><button className="btn" onClick={confirm} disabled={result.errors.length > 0 || !result.rows.length}>Import {result.rows.length} rows</button></div>
        </section>
      )}

      <p className="muted">Imported in this browser: <b data-testid="imported-iot">{count('iot')}</b> sensor rows, <b data-testid="imported-manual">{count('manual')}</b> file rows. “Reset demo data” removes them.</p>
    </>
  )
}
