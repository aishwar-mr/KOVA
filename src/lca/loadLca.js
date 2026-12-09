import { csvObjects } from '../data/parse.js'
import { lcaModel } from './engine.js'

export async function loadLca(base, model) {
  const names = ['products', 'bom', 'workorders', 'process', 'chemicals']
  const texts = await Promise.all(names.map(async (n) => {
    const res = await fetch(new URL(`${n}.csv`, base))
    if (!res.ok) throw new Error(`${n}.csv: ${res.status}`)
    return res.text()
  }))
  const [products, bom, workorders, steps, chemicals] = texts.map(csvObjects)
  return lcaModel({ model, products, bom, workorders, steps, chemicals })
}
