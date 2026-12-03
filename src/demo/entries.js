export function estimate(row, model) {
  const factor = model.factors.find((f) => f.activity_type === row.activity_type)
  const machine = model.machines.find((m) => m.asset_id === row.asset_id)
  const quantity = row.quantity > 0 ? row.quantity : 0
  const timed = machine && quantity && row.output_qty > 0
  return {
    tonnes: (quantity * factor.kgco2e_per_unit) / 1000,
    perUnit: timed ? quantity / row.output_qty : null,
    efficiency: timed ? Math.round(((row.output_qty * machine.benchmark_per_unit) / quantity) * 100) : null,
  }
}

export function describe(row, model) {
  const name = model.machines.find((m) => m.asset_id === row.asset_id)?.name ?? model.factors.find((f) => f.activity_type === row.activity_type).label
  return `${name} · ${row.quantity.toLocaleString('en-IN')} ${row.unit}`
}
