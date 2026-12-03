// Browser only: turns an uploaded file into a matrix. Excel and PDF readers load on demand.
import { parseCsv, tableFromPdfText } from './parse.js'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

const MAX_BYTES = 5 * 1024 * 1024

export async function readUpload(file) {
  if (file.size > MAX_BYTES) throw new Error('File is larger than 5 MB')
  const type = file.name.split('.').pop().toLowerCase()
  if (type === 'csv') return parseCsv(await file.text())
  if (type === 'xlsx') {
    const { readSheet } = await import('read-excel-file/browser')
    return (await readSheet(file)).map((r) => r.map((v) => v ?? ''))
  }
  if (type === 'pdf') {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() })
    try {
      const doc = await task.promise
      const pages = []
      for (let n = 1; n <= doc.numPages; n++) {
        const content = await (await doc.getPage(n)).getTextContent()
        pages.push(content.items.map((i) => ({ text: i.str, x: i.transform[4], y: i.transform[5] })))
      }
      // shortcut: only text-based PDF tables with our column names; scanned bills need OCR (needs a backend).
      const matrix = tableFromPdfText(pages)
      if (!matrix.length) throw new Error('No table with our column headers found. Scanned or free-form bills are not supported yet.')
      return matrix
    } finally {
      await task.destroy()
    }
  }
  throw new Error('Use a .csv, .xlsx or .pdf file')
}
