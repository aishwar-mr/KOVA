import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LETTER_VERSION, ago } from './track.js'
import { fromReport } from './report.js'
import { useLimit } from '../demo/ShowMore.jsx'

const when = (at) => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export default function Tracking({ tags, now, act }) {
  const [serial, setSerial] = useState('')
  const [paste, setPaste] = useState('')
  const [problem, setProblem] = useState('')
  const [listed, more] = useLimit(tags, 8)
  const tag = tags.find((t) => t.serial === serial) ?? tags[0]
  const last = tag?.trail.at(-1)
  const done = tag?.state === 'Collected / recycled'
  const [watching, setWatching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState(null) // { report } or { error }
  const real = tags.find((t) => t.real)
  // Asks the helper on this computer (scripts/tag-bridge.py) for the physical tag's latest report.
  const locate = useRef(null)
  locate.current = async () => {
    setBusy(true)
    try {
      const r = await fetch('http://127.0.0.1:8765/locate', { method: 'POST' })
      const report = await r.json()
      if (!r.ok) throw new Error(report.error)
      if (!(real.trail.at(-1)?.at >= report.at)) act(real, 'report', { lat: report.lat, lng: report.lng, at: report.at })
      setLive({ report })
    } catch (e) {
      setLive({ error: e instanceof TypeError ? 'The tag helper is not running on this computer.' : e.message })
    }
    setBusy(false)
  }
  // After the first press, look again every minute while this page stays open.
  const following = watching && real?.consent && real.state !== 'Collected / recycled'
  useEffect(() => {
    if (!following) return
    locate.current()
    const id = setInterval(() => locate.current(), 60000)
    return () => clearInterval(id)
  }, [following])
  if (!tag) return <p className="loading">No tagged products.</p>
  const addReport = () => {
    const { report, error } = fromReport(paste)
    const target = report && tags.find((t) => t.serial === report.serial)
    if (error || !target) return setProblem(error ?? 'That serial has no tag.')
    if (!target.consent) return setProblem(`${target.serial} has not opted in, so the report is discarded.`)
    act(target, 'report', { lat: report.lat, lng: report.lng, at: report.at })
    setSerial(target.serial); setPaste(''); setProblem('')
  }
  const sample = JSON.stringify({ serial: tag.serial, device_id: tag.device, source: 'google', lat: 18.55, lng: 73.9, seen_at: new Date(now - 600000).toISOString(), accuracy_m: 60 })
  return (
    <>
      <p className="note">A tag shows where a product was last seen, not a live position. Location is used for tracking, take-back and theft only. Consent is collected offline and recorded here by the admin.</p>
      <section className="card"><TagMap tags={tags} tag={tag} pick={setSerial} /></section>
      <div className="lca wide">
        <section className="card">
          <h2>Tagged products</h2>
          <div className="scroll"><table className="queue batches tracked">
            <thead><tr>{['Serial', 'State', 'Consent', 'Last seen'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {listed.map((t) => (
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
          {more}
        </section>
        <section className="card stack" aria-live="polite">
          <h2>{tag.serial}<small>Mattress · {tag.wo_id} · device {tag.device}</small></h2>
          <p data-testid="tag-state"><b>{tag.state}</b> · {tag.movements} movements counted</p>
          <p className="muted" data-testid="consent-line">Consent: <b>{tag.consentStatus}</b> · {tag.channel} · letter {tag.letter} · recorded {when(tag.consentAt)}</p>
          <p className="muted">{last ? `Last seen ${ago(last.at, now)} near ${last.lat}, ${last.lng}` : tag.consent ? 'No position reported yet.' : 'Not opted in: no location is recorded or shown.'}</p>
          <div className="row">
            <button className="btn" disabled={!tag.consent || done} onClick={() => (!tag.real ? act(tag, 'move') : following ? locate.current() : setWatching(true))}>Simulate movement</button>
            <button className="ghost" disabled={!tag.consent || done} onClick={() => act(tag, 'track')}>Track now</button>
            <button className="ghost" disabled={!tag.consent || done} onClick={() => act(tag, 'collect')}>Mark collected</button>
            <button className="ghost" onClick={() => act(tag, tag.consent ? 'revoke' : 'grant')}>{tag.consent ? 'Record opt-out' : 'Record opt-in'}</button>
          </div>
          {tag.real && (
            <div aria-live="polite">
              {busy && <p className="muted">Asking Google for the tag’s position…</p>}
              {live?.error && <p className="problem" role="alert">{live.error}</p>}
              {live?.report && <p data-testid="live-report">Latitude <b>{live.report.lat}</b>, longitude <b>{live.report.lng}</b> · reported {when(live.report.at)} · <a href={live.report.link} target="_blank" rel="noreferrer">Open in Google Maps</a></p>}
              {following && <p className="muted">Checking again every minute while this page is open.</p>}
            </div>
          )}
          <h2>History</h2>
          <ul className="history">
            {tag.log.map((l, i) => <li key={i}><span>{l.text}<small>{when(l.at)}</small></span></li>)}
            {!tag.log.length && <li><span className="muted">Nothing recorded yet.</span></li>}
          </ul>
        </section>
      </div>
      <details className="card stack">
        <summary><b>Add a device report</b></summary>
        <p className="muted">Paste one report (JSON). Reports for a mattress that has not opted in are discarded.</p>
        <textarea rows="3" aria-label="Device report (JSON)" value={paste} onChange={(e) => { setPaste(e.target.value); setProblem('') }} placeholder={sample} />
        {problem && <p className="problem" role="alert">{problem}</p>}
        <div className="row"><button className="btn" disabled={!paste.trim()} onClick={addReport}>Add report</button><button className="ghost" onClick={() => setPaste(sample)}>Fill an example</button></div>
      </details>
      <details className="card consent-letter">
        <summary><b>Consent letter</b> (given in store, or emailed after an online purchase)</summary>
        <p>We would like to fit a small tag to the mattress you bought from us. The tag records <b>when the mattress is moved and where it was last seen</b>. We use this only for <b>tracking, take-back and theft</b>, and for nothing else. We do not sell it or use it for marketing.</p>
        <p>You do not have to agree: the purchase is complete either way. If you agree, you can change your mind at any time by replying to this email or telling the store; we then delete your location history.</p>
        <p className="muted">Letter version {LETTER_VERSION}.</p>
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
  useEffect(() => {
    if (tag.real && last) return void map.current.setView([last.lat, last.lng], 15, { animate: false })
    const spots = tags.map((t) => t.trail.at(-1)).filter(Boolean).map((p) => [p.lat, p.lng])
    if (spots.length > 1) map.current.fitBounds(spots, { padding: [40, 40], maxZoom: 9, animate: false })
    else if (last) map.current.setView([last.lat, last.lng], 11, { animate: false })
  }, [tag.serial, last?.at])
  return <div ref={box} className="map" role="region" aria-label="Map of last seen positions" />
}
