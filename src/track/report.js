// A device report as a relay (Apple or Google network) would hand it to the plant. One JSON object per report.
// Optional fields: accuracy_m, received_at, activity_s, battery_pct (only if the device can send them).
export const SOURCES = ['apple', 'google']

export function fromReport(raw) {
  let m
  try { m = typeof raw === 'string' ? JSON.parse(raw) : raw } catch { return { error: 'Not valid JSON' } }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { error: 'Expected one JSON object' }
  const text = (k) => (typeof m[k] === 'string' ? m[k].trim() : '')
  const num = (k) => (m[k] === undefined || m[k] === '' ? undefined : Number(m[k]))
  const serial = text('serial'), device_id = text('device_id'), source = text('source').toLowerCase()
  const lat = num('lat'), lng = num('lng'), seen = Date.parse(text('seen_at'))
  if (!serial || serial.length > 60) return { error: 'serial is missing' }
  if (!device_id || device_id.length > 40) return { error: 'device_id is missing' }
  if (!SOURCES.includes(source)) return { error: `source must be ${SOURCES.join(' or ')}` }
  if (!(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180)) return { error: 'lat and lng must be real coordinates' }
  if (Number.isNaN(seen)) return { error: 'seen_at must be an ISO date-time' }
  for (const k of ['accuracy_m', 'activity_s', 'battery_pct']) if (num(k) !== undefined && !(num(k) >= 0)) return { error: `${k} must be a number of 0 or more` }
  if (num('battery_pct') > 100) return { error: 'battery_pct cannot exceed 100' }
  return { report: { serial, device_id, source, lat, lng, at: seen, accuracy_m: num('accuracy_m'), battery_pct: num('battery_pct') } }
}
