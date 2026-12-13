import { PUBLISHABLE_KEY, SUPABASE_URL } from '../auth/auth.js'

// Pure field sets for the two passport views. Consumer is a strict subset of full.
export const consumerFields = (pp, product) => [
  ['Product', product.name],
  ['Category', pp.category],
  ['Flammability (FR)', `${pp.fr_rating}, ${pp.fr_treatment}`],
  ['Extended producer responsibility', pp.epr_status],
  ['Take-back', pp.take_back],
  ['Recyclability', pp.recyclability],
  ['Spare parts', pp.spare_parts],
  ['Repairability', pp.repairability],
  ['Buy-back', pp.buyback_note],
  ['Care', pp.care],
  ['Warranty', `${pp.warranty_years} years`],
  ['Expected life', `${pp.expected_life_years} years`],
]

export const fullOnlyFields = (pp) => [
  ['BIS licence', pp.bis_licence],
  ['Fibre composition', pp.fibre_composition],
  ['GSM', pp.gsm],
  ['Weave', pp.weave],
  ['Dye certificate', pp.dye_certificate],
  ['Chemical certificate', pp.chemical_certificate],
  ['Provenance cluster', pp.provenance_cluster],
]

export const fullFields = (pp, product) => [...consumerFields(pp, product), ...fullOnlyFields(pp)]

// Chemicals of this product: its process stages plus bought-in materials; same filtering as the Process page.
export const chemicalsFor = (chemicals, parts, steps) => chemicals.filter((c) =>
  (c.stage.startsWith('Bought in') || steps.some((s) => s.stage === c.stage))
  && (c.material !== 'PU foam' || parts.some((b) => b.factor_id === 'pu_foam'))
  && (c.material !== 'Rubberised coir' || parts.some((b) => b.factor_id === 'coir')))

// Living passport (Psarommatis & May, 2026): the record grows after sale. Public read, so no key beyond the publishable one.
export const EVENT_LABELS = { sold: 'Sold', repaired: 'Repaired', part_replaced: 'Part replaced', owner_changed: 'New owner', collected: 'Collected for recycling', recycled: 'Recycled' }

export async function history(serial, fetcher = fetch) {
  const url = `${SUPABASE_URL}/rest/v1/unit_events?serial=eq.${encodeURIComponent(serial)}&select=type,at,note&order=at.asc,id.asc`
  try {
    const r = await fetcher(url, { headers: { apikey: PUBLISHABLE_KEY } })
    return r.ok ? await r.json() : []
  } catch { return [] }
}

// Material passport handed to the recycler when a unit is collected (Psarommatis & May, 2026): per material,
// how much mass is recoverable and into what. Derived from the product's BOM and its recovery rates. Pure.
export const materialPassport = (parts) => parts.map((b) => ({
  part: b.part,
  material: b.material,
  mass_kg: Number(b.mass_kg_per_unit),
  recoverable_pct: Number(b.recoverable_pct),
  recovered_kg: Number((Number(b.mass_kg_per_unit) * Number(b.recoverable_pct) / 100).toFixed(3)),
  recycled_into: Number(b.recycled_pct) ? b.recycled_type : null,
  route: b.recovery,
}))

export const urls = (serial, href) => ({
  consumer: new URL(`./#/p/${encodeURIComponent(serial)}`, href).href,
  full: new URL(`./#/passport/${encodeURIComponent(serial)}`, href).href,
})
