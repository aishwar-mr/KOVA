// Sensor channel. A device (or gateway) sends one JSON message per reading interval.
// shortcut: no live endpoint on GitHub Pages; messages are pasted or simulated until a backend or MQTT broker exists.
const PLANT_OFFSET = '+05:30'
const STARTS = { A: '06', B: '14', C: '22' }

export function fromMessage(m) {
  const found = /^(\d{4}-\d{2}-\d{2})T(\d{2}):\d{2}(?::\d{2})?(\+05:30)$/.exec(m?.timestamp ?? '')
  // An unreadable timestamp leaves date blank, so validation reports it.
  let date = '', shift = ''
  if (found) {
    const hour = Number(found[2])
    shift = hour >= 6 && hour < 14 ? 'A' : hour >= 14 && hour < 22 ? 'B' : 'C'
    const day = new Date(found[1])
    if (hour < 6) day.setUTCDate(day.getUTCDate() - 1) // night shift belongs to the day it started
    date = day.toISOString().slice(0, 10)
  }
  return {
    date, shift, asset_id: m?.asset_id, job_id: m?.job_id, activity_type: m?.activity_type, quantity: m?.value,
    unit: m?.unit, output_qty: m?.output_qty, run_hours: m?.run_hours,
    ref: m?.device_id && m?.timestamp ? `${m.device_id}@${m.timestamp}` : '',
  }
}

// Machine shifts with no reading, on the days of the latest month that have data.
export function gaps(rows, machines) {
  const latest = rows.reduce((a, r) => (r.date > a ? r.date : a), '')
  const month = rows.filter((r) => r.date.startsWith(latest.slice(0, 7)))
  const dates = [...new Set(month.map((r) => r.date))].sort()
  const have = new Set(month.map((r) => `${r.date}|${r.shift}|${r.asset_id}`))
  return dates.flatMap((date) => machines.flatMap((m) => Object.keys(STARTS)
    .filter((shift) => !have.has(`${date}|${shift}|${m.asset_id}`))
    .map((shift) => ({ date, shift, machine: m, month }))))
}

// Demo stand-in for devices: one message for every gap.
export function simulate(rows, machines) {
  const mean = (list, key) => Number((list.reduce((a, r) => a + (r[key] ?? 0), 0) / list.length).toFixed(1))
  return gaps(rows, machines).flatMap(({ date, shift, machine: m, month }) => {
    const like = month.filter((r) => r.asset_id === m.asset_id && r.shift === shift)
    if (!like.length) return []
    return [{
      device_id: `SIM-${m.asset_id}`, asset_id: m.asset_id, timestamp: `${date}T${STARTS[shift]}:00:00${PLANT_OFFSET}`,
      activity_type: m.activity_type, value: mean(like, 'quantity'), unit: like[0].unit,
      output_qty: mean(like, 'output_qty'), run_hours: mean(like, 'run_hours'),
    }]
  })
}
