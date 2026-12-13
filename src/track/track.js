// Simulated afterlife tracking. Everything is derived from a fixed sample plus the events stored in this browser.
// All positions are invented city points: never put a real device report in this public site.
// Consent is captured offline (a signed letter in store, or an email reply after an online purchase) and only
// recorded here by the plant admin. The customer-facing site has no consent control.
export const TYPES = ['move', 'track', 'collect', 'grant', 'revoke', 'report']
export const LETTER_VERSION = 'CL-1'
// The one mattress that carries the physical ESP32 tag: its positions come only from real reports.
export const REAL_TAG = 'KV-COIR-202603-0002'
const HOUR = 3600000
const DAY = 24 * HOUR

// [city, lat, lng, hours since last report, channel, consent status, collected]
const SEEDS = [
  ['Pune', 18.52, 73.857, 5, 'In-store letter', 'Opted in'], ['Mumbai', 19.076, 72.878, 30, 'Online email', 'Opted in'],
  ['Bengaluru', 12.972, 77.595, 2, 'In-store letter', 'Opted in'], ['Hyderabad', 17.385, 78.487, 76, 'Online email', 'Awaiting reply'],
  ['Ahmedabad', 23.023, 72.571, 12, 'In-store letter', 'Opted in'], ['Nashik', 19.998, 73.79, 200, 'In-store letter', 'Opted in', true],
  ['Chennai', 13.083, 80.271, 0, 'In-store letter', 'Opted out'], ['Delhi', 28.614, 77.209, 50, 'Online email', 'Opted in'],
]

const deviceId = (serial) => `TAG-${[...serial].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).toUpperCase().padStart(8, '0').slice(-6)}`

export function registry(units, events, now) {
  // newest batches first: one tagged mattress per seed
  const sold = [...units].sort((a, b) => b.wo_id.slice(-7).localeCompare(a.wo_id.slice(-7)) || a.serial.localeCompare(b.serial)).slice(0, SEEDS.length)
  return sold.map((unit, i) => {
    const [city, lat, lng, hours, channel, status, collected] = SEEDS[i]
    const consent = status === 'Opted in'
    const tag = {
      ...unit, city, channel, consent, consentStatus: status, consentAt: now - (10 + i) * DAY, letter: LETTER_VERSION, device: deviceId(unit.serial), movements: 0,
      state: collected ? 'Collected / recycled' : 'Idle',
      trail: consent ? [{ lat, lng, at: now - hours * HOUR }] : [],
      log: [],
    }
    if (unit.serial === REAL_TAG) Object.assign(tag, { real: true, city: 'Real ESP32 tag', trail: [] })
    for (const e of events) if (e.serial === unit.serial) apply(tag, e)
    return tag
  })
}

function apply(tag, { type, at, n, lat, lng }) {
  const note = (text) => tag.log.unshift({ at, text })
  if (type === 'revoke') {
    // withdrawing consent deletes the location history; a handed-over unit stays handed over
    Object.assign(tag, { consent: false, consentStatus: 'Opted out', consentAt: at, trail: [], log: [], movements: n ?? 0, state: tag.state === 'Collected / recycled' ? tag.state : 'Idle' })
    return note('Opted out: location history deleted')
  }
  if (type === 'grant') { Object.assign(tag, { consent: true, consentStatus: 'Opted in', consentAt: at }); return note(`Opted in (${tag.channel})`) }
  if (!tag.consent || tag.state === 'Collected / recycled') return // no consent, no record
  if (type === 'collect') { tag.state = 'Collected / recycled'; return note('Handed over for recycling') }
  if (type === 'track') return note(tag.trail.length ? 'Track now: fetched the latest report' : 'Track now: no reports yet')
  if (type === 'report') {
    tag.trail.push({ lat, lng, at })
    tag.state = 'Tracking active'
    return note('New position reported (device report)')
  }
  // First movement past the 150 s threshold wakes the tag; a later one with a changed position starts tracking.
  tag.movements += 1
  if (tag.state === 'Idle') { tag.state = 'Motion detected'; return note('150 s of movement detected') }
  const from = tag.trail.at(-1) ?? { lat: 20.59, lng: 78.96 }
  tag.trail.push({ lat: Number((from.lat + 0.018).toFixed(4)), lng: Number((from.lng + 0.024).toFixed(4)), at })
  tag.state = 'Tracking active'
  note('New position reported')
}

// Adds an event. Withdrawing consent deletes that product's stored history (a handover stays) and keeps only the count.
export function record(events, tag, type, at, extra = {}) {
  if (type !== 'revoke') return [...events, { serial: tag.serial, type, at, ...extra }]
  return [...events.filter((e) => e.serial !== tag.serial || e.type === 'collect'), { serial: tag.serial, type, at, n: tag.movements }]
}

export const alerts = (tags) => tags.flatMap((t) => t.log.filter((l) => l.text.startsWith('New position reported')).map((l) => ({ ...l, serial: t.serial }))).sort((a, b) => b.at - a.at)

export function ago(at, now) {
  const minutes = Math.max(0, Math.round((now - at) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  return minutes < 2880 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`
}
