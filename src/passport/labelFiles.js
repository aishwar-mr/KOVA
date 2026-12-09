import QRCode from 'qrcode'

// Saves a file to the user's computer from the browser. Nothing is uploaded.
export function save(name, blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}

export const qrSvg = (url) => QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' })
export const qrPng = async (url) => (await fetch(await QRCode.toDataURL(url, { margin: 2, width: 600, errorCorrectionLevel: 'M' }))).blob()

const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&') // Helvetica text: ASCII only

// A6 label as a PDF: vector QR codes (they stay sharp at any print size) plus serial and links. Written by hand: no library.
export function labelPdf({ serial, product, consumerUrl, fullUrl }) {
  const W = 298, H = 420, SIZE = 120, GAP = 18, LEFT = (W - 2 * SIZE - GAP) / 2
  const out = []
  const qr = (url, x, top) => {
    const { size, get } = (({ modules }) => ({ size: modules.size, get: (r, c) => modules.get(r, c) }))(QRCode.create(url, { errorCorrectionLevel: 'M' }))
    const unit = SIZE / (size + 8) // 4-module quiet zone on every side
    out.push('1 1 1 rg', `${x} ${H - top - SIZE} ${SIZE} ${SIZE} re f`, '0 0 0 rg')
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (get(r, c)) out.push(`${(x + (c + 4) * unit).toFixed(2)} ${(H - top - (r + 5) * unit).toFixed(2)} ${unit.toFixed(2)} ${unit.toFixed(2)} re f`)
  }
  const text = (font, pt, x, y, s) => out.push(`BT /${font} ${pt} Tf ${x} ${y} Td (${ascii(s)}) Tj ET`)
  text('F2', 18, LEFT, H - 40, 'KOVA')
  text('F1', 9, LEFT, H - 58, product.slice(0, 60))
  text('F2', 12, LEFT, H - 78, serial)
  qr(consumerUrl, LEFT, 100); qr(fullUrl, LEFT + SIZE + GAP, 100)
  text('F2', 9, LEFT, H - 236, 'Consumer (public)'); text('F2', 9, LEFT + SIZE + GAP, H - 236, 'Full passport (sign-in)')
  text('F1', 5, LEFT, H - 270, consumerUrl.slice(0, 95)); text('F1', 5, LEFT, H - 280, fullUrl.slice(0, 95))
  text('F1', 6, LEFT, 30, 'Sample label for a fictitious product. Prototype, not a compliance mark.')

  const stream = out.join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ]
  let pdf = '%PDF-1.4\n'
  const at = objects.map((body, i) => { const start = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return start })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new Blob([pdf], { type: 'application/pdf' })
}
