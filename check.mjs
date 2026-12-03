// Headless check. `npm run check` tests the built site; `npm run check -- <url>` tests a deployed one.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'

const server = process.argv[2] ? null : await preview()
const base = process.argv[2] ?? server.resolvedUrls.local[0]
const browser = await chromium.launch()
let failed = false
mkdirSync('.screenshots', { recursive: true })

for (const width of [1280, 360]) {
  for (const path of ['', 'app/']) {
    const page = await browser.newPage({ viewport: { width, height: 800 } })
    const problems = []
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('requestfailed', (r) => problems.push(`request failed ${r.url()}`))
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
    await page.goto(base + path, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    problems.push(...(await page.evaluate(async () => {
      const out = []
      if (!document.querySelector('h1')) out.push('page did not render')
      if (document.documentElement.scrollWidth > innerWidth) out.push('horizontal overflow')
      if ([...document.images].some((i) => !i.naturalWidth)) out.push('broken image')
      const hero = document.querySelector('.hero')
      if (hero && getComputedStyle(hero).backgroundColor !== 'rgb(18, 33, 28)') out.push('hero lost its dark background')
      const cta = document.querySelector('header nav .btn')
      if (cta && innerWidth - cta.getBoundingClientRect().right < 20) out.push('header button touches the edge')
      for (const a of document.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href')
        if (href.startsWith('#')) { if (!document.getElementById(href.slice(1))) out.push(`missing anchor ${href}`) }
        else if (!(await fetch(a.href)).ok) out.push(`broken link ${href}`)
      }
      return out
    })))
    await page.screenshot({ path: `.screenshots/${width}-${path ? 'app' : 'home'}.png`, fullPage: true })
    console.log(width, `/${path}`, problems.length ? problems : 'ok')
    failed ||= problems.length > 0
    await page.close()
  }
}
await browser.close()
await server?.close()
process.exit(failed ? 1 : 0)
