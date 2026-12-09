import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LETTER_VERSION, ago } from './track.js'
import { fromReport } from './report.js'

const when = (at) => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export default function Tracking({ tags, now, act }) {
  const [serial, setSerial] = useState('')
  const [paste, setPaste] = useState('')
  const [problem, setProblem] = useState('')
  const tag = tags.find((t) => t.serial === serial) ?? tags[0]
  const last = tag?.trail.at(-1)
  const done = tag?.state === 'Collected / recycled'
  if (!tag) return <p className="loading">No tagged products.</p>
  const addReport = () => {
    const { report, error } = fromReport(paste)
    const target = report && tags.find((t) => t.serial === report.serial)
    if (error || !target) return setProblem(error ?? 'That serial has no tag in this sample.')
    if (!target.consent) return setProblem(`${target.serial} has not opted in, so the report is discarded.`)
    act(target, 'report', { lat: report.lat, lng: report.lng, at: report.at })
    setSerial(target.serial); setPaste(''); setProblem('')
  }
  const sample = JSON.stringify({ serial: tag.serial, device_id: tag.device, source: 'google', lat: 18.55, lng: 73.9, seen_at: new Date(now - 600000).toISOString(), accuracy_m: 60 })
  return (
    <>
      <p className="note"><b>Simulated tracking.</b> Mattresses, tags and positions are invented; no device is connected. A real tag shows where it was last seen, not a live position. Location is used for tracking, take-back and theft only. Real customer data needs legal review under India's DPDP Act first.</p>
      <p className="note">Consent is collected offline: a signed letter in store, or an email reply after an online purchase. It is never asked on the website; the admin records the answer here.</p>
      <section className="card"><TagMap tags={tags} tag={tag} pick={setSerial} /></section>
      <div className="lca">
        <section className="card">
          <h2>Tagged products</h2>
          <div className="scroll"><table className="queue batches tracked">
            <thead><tr>{['Serial', 'State', 'Consent', 'Last seen'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {tags.map((t) => (
                <tr key={t.serial} aria-selected={t === tag} tabIndex={0} onClick={() => setSerial(t.serial)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSerial(t.serial))}>
                  <th scope="row">{t.serial}<small>{t.consent ? t.city : 'Location not recorded'}</small></th>
                  <td data-label="State">{t.state}</td>
                  <td data-label="Consent">{t.consentStatus}<small>{t.channel}</small></td>
                  <td data-label="Last seen">{t.trail.length ? ago(t.trail.at(-1).at, now) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
        <section className="card stack" aria-live="polite">
          <h2>{tag.serial}<small>Mattress · {tag.wo_id} · device {tag.device}</small></h2>
          <p data-testid="tag-state"><b>{tag.state}</b> · {tag.movements} movements counted</p>
          <p className="muted" data-testid="consent-line">Consent: <b>{tag.consentStatus}</b> · {tag.channel} · letter {tag.letter} · recorded {when(tag.consentAt)}</p>
          <p className="muted">{last ? `Last seen ${ago(last.at, now)} near ${last.lat}, ${last.lng}` : tag.consent ? 'No position reported yet.' : 'Not opted in: no location is recorded or shown.'}</p>
          <div className="row">
            <button className="btn" disabled={!tag.consent || done} onClick={() => act(tag, 'move')}>Simulate movement</button>
            <button className="ghost" disabled={!tag.consent || done} onClick={() => act(tag, 'track')}>Track now</button>
            <button className="ghost" disabled={!tag.consent || done} onClick={() => act(tag, 'collect')}>Mark collected</button>
            <button className="ghost" onClick={() => act(tag, tag.consent ? 'revoke' : 'grant')}>{tag.consent ? 'Record opt-out (deletes history)' : 'Record opt-in'}</button>
          </div>
          <h2>History</h2>
          <ul className="history">
            {tag.log.map((l, i) => <li key={i}><span>{l.text}<small>{when(l.at)}</small></span></li>)}
            {!tag.log.length && <li><span className="muted">Nothing recorded yet.</span></li>}
          </ul>
        </section>
      </div>
      <section className="card stack">
        <h2>Add a device report</h2>
        <p className="muted">Paste one report as a relay would hand it over. Needed: serial, device_id, source (apple or google), lat, lng, seen_at. Optional: accuracy_m, battery_pct. Reports for a mattress that has not opted in are discarded.</p>
        <textarea rows="3" aria-label="Device report (JSON)" value={paste} onChange={(e) => { setPaste(e.target.value); setProblem('') }} placeholder={sample} />
        {problem && <p className="problem" role="alert">{problem}</p>}
        <div className="row"><button className="btn" disabled={!paste.trim()} onClick={addReport}>Add report</button><button className="ghost" onClick={() => setPaste(sample)}>Fill an example</button></div>
      </section>
      <details className="card consent-letter">
        <summary><b>Sample consent letter</b> (given in store, or emailed after an online purchase)</summary>
        <p>We would like to fit a small tag to the mattress you bought from us. The tag records <b>when the mattress is moved and where it was last seen</b>. We use this only for <b>tracking, take-back and theft</b>, and for nothing else. We do not sell it or use it for marketing.</p>
        <p>You do not have to agree: the purchase is complete either way. If you agree, you can change your mind at any time by replying to this email or telling the store; we then delete your location history.</p>
        <p className="muted">Letter version {LETTER_VERSION}. Sample wording, not legal advice: have it reviewed before real use.</p>
      </details>
    </>
  )
}

function TagMap({ tags, tag, pick }) {
  const box = useRef(null)
  const map = useRef(null)
  const marks = useRef(null)
  useEffect(() => {
    map.current = L.map(box.current, { scrollWheelZoom: false }).setView([20.6, 78.9], 4)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map.current)
    marks.current = L.layerGroup().addTo(map.current)
    return () => map.current.remove()
  }, [])
  useEffect(() => {
    marks.current.clearLayers()
    for (const t of tags) {
      const last = t.trail.at(-1)
      if (!last) continue
      const on = t.serial === tag.serial
      if (on && t.trail.length > 1) L.polyline(t.trail.map((p) => [p.lat, p.lng]), { color: '#0e5e55' }).addTo(marks.current)
      L.circleMarker([last.lat, last.lng], { radius: on ? 10 : 7, color: on ? '#c4122f' : '#0e5e55', fillOpacity: 0.7 })
        .bindTooltip(t.serial).on('click', () => pick(t.serial)).addTo(marks.current)
    }
  }, [tags, tag, pick])
  // recentre only when the selection or its latest position changes
  const last = tag.trail.at(-1)
  useEffect(() => { if (last) map.current.setView([last.lat, last.lng], 11, { animate: false }) }, [tag.serial, last?.at])
  return <div ref={box} className="map" role="region" aria-label="Map of last seen positions" />
}
