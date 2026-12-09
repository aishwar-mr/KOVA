// Checks every passage quote and figure against the saved source text in docs/sources (private, not in git).
import { readFileSync, existsSync } from 'node:fs'
const norm = (s) => s.replace(/-\s*\n\s*/g, '').replace(/\s+/g, '').toLowerCase()
const list = JSON.parse(readFileSync('supabase/knowledge/passages.json', 'utf8'))
let bad = 0, checked = 0, unchecked = 0
for (const p of list) {
  if (!p.source_file) { unchecked++; continue }
  const f = `docs/sources/${p.source_file}`
  if (!existsSync(f)) { console.log(`MISSING source ${f}`); bad++; continue }
  const text = norm(readFileSync(f, 'utf8'))
  const ok = text.includes(norm(p.quote.replace(/-\s+/g, ''))) || text.includes(norm(p.quote))
  const figs = p.figure_check.filter((x) => !text.includes(norm(x)))
  checked++
  if (!ok || figs.length) { bad++; console.log(`FAIL ${p.id}: ${!ok ? 'quote not found ' : ''}${figs.length ? 'figures missing ' + figs : ''}`) }
}
console.log(`${checked} checked, ${unchecked} not checked locally, ${bad} failed`)
process.exit(bad ? 1 : 0)
