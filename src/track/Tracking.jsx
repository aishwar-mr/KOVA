import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ago } from './track.js'

const when = (at) => new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export default function Tracking({ tags, now, act }) {
  const [serial, setSerial] = useState('')
  const tag = tags.find((t) => t.serial === serial) ?? tags[0]
  const last = tag?.trail.at(-1)
  const done = tag?.state === 'Collected / recycled'
  if (!tag) return <p className="loading">No tagged products.</p>
  return (
    <>
      <p className="note"><b>Simulated tracking.</b> Mattresses, tags and positions are invented; no device is connected. A real tag shows where it was last seen, not a live position. Location is used for tracking, take-back and theft only.</p>
      <section className="card"><TagMap tags={tags} tag={tag} pick={setSerial} /></section>
      <div className="lca">
        <section className="card">
          <h2>Tagged products</h2>
          <div className="scroll"><table className="queue batches">
            <thead><tr>{['Serial', 'State', 'Last seen'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {tags.map((t) => (
                <tr key={t.serial} aria-selected={t === tag} tabIndex={0} onClick={() => setSerial(t.serial)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSerial(t.serial))}>
                  <th scope="row">{t.serial}<small>{t.consent ? t.city : 'No consent'}</small></th>
                  <td>{t.state}</td>
                  <td>{t.trail.length ? ago(t.trail.at(-1).at, now) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
        <section className="card stack" aria-live="polite">
          <h2>{tag.serial}<small>Mattress · {tag.wo_id}</small></h2>
          <p data-testid="tag-state"><b>{tag.state}</b> · consent {tag.consent ? 'granted' : 'not granted'} · {tag.movements} movements counted</p>
          <p className="muted">{last ? `Last seen ${ago(last.at, now)} near ${last.lat}, ${last.lng}` : tag.consent ? 'No position reported yet.' : 'No consent: no location is recorded or shown.'}</p>
          <div className="row">
            <button className="btn" disabled={!tag.consent || done} onClick={() => act(tag, 'move')}>Simulate movement</button>
            <button className="ghost" disabled={!tag.consent || done} onClick={() => act(tag, 'track')}>Track now</button>
            <button className="ghost" disabled={!tag.consent || done} onClick={() => act(tag, 'collect')}>Mark collected</button>
            <button className="ghost" onClick={() => act(tag, tag.consent ? 'revoke' : 'grant')}>{tag.consent ? 'Withdraw consent (deletes history)' : 'Record consent'}</button>
          </div>
          <h2>History</h2>
          <ul className="history">
            {tag.log.map((l, i) => <li key={i}><span>{l.text}<small>{when(l.at)}</small></span></li>)}
            {!tag.log.length && <li><span className="muted">Nothing recorded yet.</span></li>}
          </ul>
        </section>
      </div>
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
      if (on && t.trail.length > 1) L.polyline(t.trail.map((p) => [p.lat, p.lng]), { color: '#157a52' }).addTo(marks.current)
      L.circleMarker([last.lat, last.lng], { radius: on ? 10 : 7, color: on ? '#12211c' : '#157a52', fillOpacity: 0.7 })
        .bindTooltip(t.serial).on('click', () => pick(t.serial)).addTo(marks.current)
    }
  }, [tags, tag, pick])
  // recentre only when the selection or its latest position changes
  const last = tag.trail.at(-1)
  useEffect(() => { if (last) map.current.setView([last.lat, last.lng], 11, { animate: false }) }, [tag.serial, last?.at])
  return <div ref={box} className="map" role="region" aria-label="Map of last seen positions" />
}
