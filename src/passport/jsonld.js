import { consumerFields, EVENT_LABELS } from './passport.js'

// The unit as schema.org Product JSON-LD, so other systems can read the passport in a standard schema.
// @id is the passport URL itself: a resolvable identifier, GS1 Digital Link in style. Pure, no I/O.
export function passportJsonld({ serial, pp, product, events = [], id }) {
  return {
    '@context': ['https://schema.org', { gs1: 'https://ref.gs1.org/voc/' }],
    '@type': 'Product',
    '@id': id,
    name: product.name,
    category: pp.category,
    sku: pp.product_id ?? product.product_id,
    serialNumber: serial,
    material: pp.fibre_composition || undefined,
    manufacturer: { '@type': 'Organization', name: 'KOVA' },
    additionalProperty: consumerFields(pp, product).map(([name, value]) => ({ '@type': 'PropertyValue', name, value: String(value) })),
    subjectOf: events.map((e) => ({ '@type': 'Event', name: EVENT_LABELS[e.type] ?? e.type, startDate: e.at, description: e.note || undefined })),
  }
}

// Stable stringify: sort keys and drop undefined, so the same data always hashes the same.
const canonical = (v) => Array.isArray(v) ? v.map(canonical)
  : (v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => (v[k] === undefined ? o : (o[k] = canonical(v[k]), o)), {}) : v)

// SHA-256 fingerprint of the passport data, for checking a shared copy has not been altered (integrity, not authenticity).
export async function fingerprint(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(canonical(obj)))
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
