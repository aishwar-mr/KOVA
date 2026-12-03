// One row format for every channel: sensors, CSV, Excel and PDF.
export const COLUMNS = ['date', 'shift', 'asset_id', 'job_id', 'activity_type', 'quantity', 'unit', 'output_qty', 'run_hours', 'source', 'ref']
export const REQUIRED = ['date', 'asset_id', 'activity_type', 'quantity', 'unit']
export const MAX_ROWS = 20000

const text = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim())
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s)

export function fromMatrix(matrix) {
  const clean = matrix.map((r) => r.map(text))
  const at = clean.findIndex((r) => REQUIRED.every((c) => r.map((h) => h.toLowerCase()).includes(c)))
  if (at < 0) throw new Error(`No header row found. Required columns: ${REQUIRED.join(', ')}`)
  const header = clean[at].map((h) => h.toLowerCase())
  return clean.slice(at + 1).filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

const dupKey = (r) => [r.date, r.shift, r.asset_id, r.job_id, r.activity_type, r.ref].join('|')
const slotKey = (r) => [r.date, r.shift, r.asset_id, r.activity_type].join('|')

// `channel` ('iot' | 'manual') overrides whatever the input claims as its source.
export function validate(input, { machines, factors, existing = [], channel }) {
  const assets = new Set(['PLANT', ...machines.map((m) => m.asset_id)])
  const seen = new Set(existing.map(dupKey))
  const slots = new Map(existing.map((r) => [slotKey(r), r.source]))
  const rows = []
  const errors = []
  if (input.length > MAX_ROWS) return { rows, errors: [{ row: 0, message: `More than ${MAX_ROWS} rows` }] }
  input.forEach((raw, i) => {
    const get = (c) => text(raw?.[c])
    const problems = []
    const number = (c, required) => {
      const s = get(c)
      if (!s) { if (required) problems.push(`${c} is empty`); return null }
      const n = Number(s)
      if (!Number.isFinite(n) || n < 0) problems.push(`${c} "${s.slice(0, 20)}" is not a number of 0 or more`)
      return n
    }
    const row = {
      date: get('date'), shift: get('shift').toUpperCase(), asset_id: get('asset_id').toUpperCase(), job_id: get('job_id'),
      activity_type: get('activity_type').toLowerCase(), quantity: number('quantity', true), unit: get('unit'),
      output_qty: number('output_qty'), run_hours: number('run_hours'),
      source: channel ?? (get('source') === 'iot' ? 'iot' : 'manual'), ref: get('ref'),
    }
    const factor = factors.find((f) => f.activity_type === row.activity_type)
    if (!isDate(row.date)) problems.push('date must be YYYY-MM-DD')
    if (!assets.has(row.asset_id)) problems.push(`unknown asset_id "${row.asset_id.slice(0, 20)}"`)
    if (!['A', 'B', 'C', ''].includes(row.shift)) problems.push('shift must be A, B, C or blank')
    if (row.asset_id !== 'PLANT' && !row.shift) problems.push('machine rows need a shift')
    if (!factor) problems.push(`unknown activity_type "${row.activity_type.slice(0, 20)}"`)
    else if (row.unit.toLowerCase() !== factor.unit.toLowerCase()) problems.push(`unit for ${row.activity_type} must be ${factor.unit}`)
    else row.unit = factor.unit
    if (row.run_hours > 24) problems.push('run_hours cannot exceed 24')
    if (row.job_id.length > 60 || row.ref.length > 100) problems.push('job_id or ref is too long')
    if (!problems.length) {
      const other = slots.get(slotKey(row))
      if (seen.has(dupKey(row))) problems.push('duplicate of a row already recorded (use a distinct ref if it is a separate reading)')
      else if (other && other !== row.source) problems.push(`this date, shift and asset is already recorded by the ${other} channel`)
    }
    if (problems.length) errors.push({ row: i + 1, message: problems.join('; ') })
    else {
      seen.add(dupKey(row))
      slots.set(slotKey(row), row.source)
      rows.push(row)
    }
  })
  return { rows, errors }
}
