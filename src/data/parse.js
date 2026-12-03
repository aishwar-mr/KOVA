export function parseCsv(source) {
  const rows = [[]]
  let cell = ''
  let quoted = false
  const s = source.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === ',') { rows.at(-1).push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      rows.at(-1).push(cell); cell = ''; rows.push([])
    } else cell += c
  }
  if (quoted) throw new Error('CSV has an unclosed quote')
  rows.at(-1).push(cell)
  return rows.filter((r) => r.some((v) => v.trim()))
}

export const csvObjects = (source) => {
  const [header, ...rows] = parseCsv(source)
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

// Rebuilds a table from positioned PDF text: a line is a shared y, a column is the header's x.
export function tableFromPdfText(pages) {
  const matrix = []
  let columns = null
  for (const items of pages) {
    const lines = []
    for (const it of items.filter((t) => t.text.trim())) {
      const line = lines.find((l) => Math.abs(l.y - it.y) < 2)
      if (line) line.items.push(it)
      else lines.push({ y: it.y, items: [it] })
    }
    for (const { items: cells } of lines.sort((a, b) => b.y - a.y)) {
      cells.sort((a, b) => a.x - b.x)
      const words = cells.map((c) => c.text.trim().toLowerCase())
      if (words.includes('date') && words.includes('quantity')) {
        if (!columns) matrix.push(words)
        columns = cells.map((c) => c.x)
      } else if (columns) {
        const row = columns.map(() => '')
        for (const c of cells) {
          const i = Math.max(0, columns.findLastIndex((x) => x <= c.x + 3))
          row[i] += c.text.trim()
        }
        matrix.push(row)
      }
    }
  }
  return matrix
}
