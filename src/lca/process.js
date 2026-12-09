// Regroups one batch result (computeBatch) along the product's route, so the stages reconcile with the footprint.
export function processView(result, lm, model) {
  const energy = result.parts.filter((p) => p.stage === 'Process energy')
  const sum = (list, key) => list.reduce((a, p) => a + p[key], 0)
  const route = lm.steps.filter((s) => s.product_id === result.wo.product_id).sort((a, b) => a.seq - b.seq)
  const onRoute = new Set(route.map((s) => s.asset_id))
  const step = (name, asset_id, own) => ({
    name, machine: model.machines.find((m) => m.asset_id === asset_id)?.name ?? asset_id,
    quantity: sum(own, 'quantity'), unit: own[0]?.unit ?? '', kgco2e: sum(own, 'kgco2e'),
  })
  const stages = []
  const add = (stage, item) => {
    let found = stages.find((s) => s.stage === stage)
    if (!found) stages.push(found = { stage, steps: [], kgco2e: 0 })
    found.steps.push(item)
    found.kgco2e += item.kgco2e
  }
  for (const s of route) add(s.stage, step(s.sub_process, s.asset_id, energy.filter((p) => p.asset_id === s.asset_id)))
  // imported readings tagged to this batch on a machine outside its route must not vanish from the total
  for (const id of new Set(energy.filter((p) => !onRoute.has(p.asset_id)).map((p) => p.asset_id))) {
    add('Other tagged readings', step(id, id, energy.filter((p) => p.asset_id === id)))
  }
  const of = (stage) => sum(result.parts.filter((p) => p.stage === stage), 'kgco2e')
  return { stages, materials: of('Materials'), shared: of('Facility overhead') }
}
