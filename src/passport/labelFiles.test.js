import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import jsQR from 'jsqr'
import QRCode from 'qrcode'
import { labelPdf } from './labelFiles.js'

const label = { serial: 'KV-COIR-202603-0001', product: 'Rubberised coir (test)', consumerUrl: 'https://example.test/KOVA/app/#/p/KV-COIR-202603-0001', fullUrl: 'https://example.test/KOVA/app/#/passport/KV-COIR-202603-0001' }

test('the label PDF is a valid one-page PDF with the serial on it', async () => {
  const bytes = new Uint8Array(await labelPdf(label).arrayBuffer())
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-')
  const pdf = await getDocument({ data: bytes, useSystemFonts: true }).promise
  assert.equal(pdf.numPages, 1)
  const text = (await (await pdf.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ')
  assert.ok(text.includes(label.serial) && text.includes('Consumer (public)'), text)
})

test('the QR codes decode back to their links', () => {
  for (const url of [label.consumerUrl, label.fullUrl]) {
    const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules
    const scale = 6, quiet = 4, side = (size + 2 * quiet) * scale
    const px = new Uint8ClampedArray(side * side * 4).fill(255)
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (data[r * size + c]) {
      for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
        const i = (((r + quiet) * scale + y) * side + (c + quiet) * scale + x) * 4
        px[i] = px[i + 1] = px[i + 2] = 0
      }
    }
    assert.equal(jsQR(px, side, side)?.data, url)
  }
})
