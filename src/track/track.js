// Simulated afterlife tracking. Everything is derived from a fixed sample plus the events stored in this browser.
// All positions are invented city points: never put a real device report in this public site.
export const TYPES = ['move', 'track', 'collect', 'grant', 'revoke']
const HOUR = 3600000

// [city, lat, lng, hours since last report, consent, collected]
const SEEDS = [
  ['Pune', 18.52, 73.857, 5, true], ['Mumbai', 19.076, 72.878, 30, true], ['Bengaluru', 12.972, 77.595, 2, true],
  ['Hyderabad', 17.385, 78.487, 76, true], ['Ahmedabad', 23.023, 72.571, 12, true], ['Nashik', 19.998, 73.79, 200, true, true],
  ['Chennai', 13.083, 80.271, 0, false], ['Delhi', 28.614, 77.209, 50, true],
]

export function registry(units, events, now) {
  // newest batches first: one tagged mattress per seed
  const sold = [...units].sort((a, b) => b.wo_id.slice(-7).localeCompare(a.wo_id.slice(-7)) || a.serial.localeCompare(b.serial)).slice(0, SEEDS.length)
  return sold.map((unit, i) => {
    const [city, lat, lng, hours, consent, collected] = SEEDS[i]
    const tag = {
      ...unit, city, consent, movements: 0,
      state: collected ? 'Collected / recycled' : 'Idle',
      trail: consent ? [{ lat, lng, at: now - hours * HOUR }] : [],
      log: [],
    }
    for (const e of events) if (e.serial === unit.serial) apply(tag, e)
    return tag
  })
}

function apply(tag, { type, at, n }) {
  const note = (text) => tag.log.unshift({ at, text })
  if (type === 'revoke') {
    Object.assign(tag, { consent: false, trail: [], log: [], state: 'Idle', movements: n ?? 0 })
    return note('Consent withdrawn: location history deleted')
  }
  if (type === 'grant') { tag.consent = true; return note('Consent recorded') }
  if (!tag.consent || tag.state === 'Collected / recycled') return // no consent, no record
  if (type === 'collect') { tag.state = 'Collected / recycled'; return note('Handed over for recycling') }
  if (type === 'track') return note(tag.trail.length ? 'Track now: fetched the latest report' : 'Track now: no reports yet')
  // First movement past the 150 s threshold wakes the tag; a later one with a changed position starts tracking.
  tag.movements += 1
  if (tag.state === 'Idle') { tag.state = 'Motion detected'; return note('150 s of movement detected') }
  const from = tag.trail.at(-1) ?? { lat: 20.59, lng: 78.96 }
  tag.trail.push({ lat: Number((from.lat + 0.018).toFixed(4)), lng: Number((from.lng + 0.024).toFixed(4)), at })
  tag.state = 'Tracking active'
  note('New position reported')
}

// Adds an event. Withdrawing consent deletes that product's stored history and keeps only the count.
export function record(events, tag, type, at) {
  if (type !== 'revoke') return [...events, { serial: tag.serial, type, at }]
  return [...events.filter((e) => e.serial !== tag.serial), { serial: tag.serial, type, at, n: tag.movements }]
}

export const alerts = (tags) => tags.flatMap((t) => t.log.filter((l) => l.text === 'New position reported').map((l) => ({ ...l, serial: t.serial }))).sort((a, b) => b.at - a.at)

export function ago(at, now) {
  const minutes = Math.max(0, Math.round((now - at) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  return minutes < 2880 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`
}
