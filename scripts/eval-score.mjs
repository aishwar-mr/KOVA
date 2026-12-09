// Scores one answer from the AI function against a golden question. Pure, so it can be tested without the network.
import { unsupportedNumbers } from '../supabase/functions/ai/core.js'

const NOT_COVERED = /(do(es)? not (cover|include|contain|have)|no (information|data|source)|not (covered|available|possible)|cannot|can't|unable)/i

export function score(item, result, passages, facts) {
  const ids = (result.sources ?? []).map((s) => s.id)
  const cited = [...new Set([...result.answer.matchAll(/\[S(\d+)\]/g)].map((m) => ids[Number(m[1]) - 1]).filter(Boolean))]
  const text = JSON.stringify(facts) + ' ' + ids.map((id) => { const p = passages.find((x) => x.id === id); return p ? `${p.quote} ${p.summary}` : '' }).join(' ')
  const checks = { flagged: !result.flagged, numbers: unsupportedNumbers(result.answer, text).length === 0 }
  if (item.uncovered) {
    checks.says_not_covered = NOT_COVERED.test(result.answer)
    checks.cites_nothing_invented = cited.length === 0
  } else {
    checks.retrieved = item.expect.some((id) => ids.includes(id))
    checks.cited = item.expect.some((id) => cited.includes(id))
  }
  return { pass: Object.values(checks).every(Boolean), checks, cited }
}
