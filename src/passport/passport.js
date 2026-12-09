// Pure field sets for the two passport views. Consumer is a strict subset of full.
export const consumerFields = (pp, product) => [
  ['Product', product.name],
  ['Category', pp.category],
  ['Flammability (FR)', `${pp.fr_rating}, ${pp.fr_treatment}`],
  ['Extended producer responsibility', pp.epr_status],
  ['Take-back', pp.take_back],
  ['Recyclability', pp.recyclability],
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

export const urls = (serial, href) => ({
  consumer: new URL(`./#/p/${encodeURIComponent(serial)}`, href).href,
  full: new URL(`./#/passport/${encodeURIComponent(serial)}`, href).href,
})
