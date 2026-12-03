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
        if (href.startsWith('#/')) continue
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
// Demo flow: sign in, filter, approve, reload, switch role.
for (const width of [1280, 360]) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' }) // no chart animation in screenshots
  const problems = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  const expect = (ok, what) => ok || problems.push(what)
  const total = () => page.getByTestId('total').textContent()
  const rows = () => page.getByRole('button', { name: 'Approve' }).count()
  const fits = async (view) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow on ${view}`)
  const shot = (name) => page.screenshot({ path: `.screenshots/${width}-${name}.png`, fullPage: true })
  try {
    await page.goto(`${base}app/`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Enter plant' }).click()
    expect((await total()) === '189.3', 'wrong monthly total')
    await fits('dashboard')
    await shot('dashboard')
    await page.getByLabel('Period').selectOption('This quarter')
    expect((await total()) === '586.8', `period filter gave ${await total()}`)
    expect((await rows()) === 4, 'expected 4 approvals')
    await page.getByRole('button', { name: 'Approve' }).first().click()
    await page.reload({ waitUntil: 'networkidle' })
    expect((await rows()) === 3, 'approval did not persist')
    await page.getByRole('button', { name: 'Operator', exact: true }).click()
    expect((await rows()) === 0, 'operator can approve')
    await shot('operator')
    if (width < 820) await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('link', { name: 'My machines' }).click()
    await page.getByText('coming in a later build step').waitFor({ timeout: 3000 })
    await fits('placeholder')
    if (width < 820) await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    expect(await page.getByRole('button', { name: 'Enter plant' }).isVisible(), 'sign out failed')
  } catch (e) {
    problems.push(e.message.split('\n')[0])
  }
  console.log(width, 'demo flow', problems.length ? problems : 'ok')
  failed ||= problems.length > 0
  await page.close()
}

await browser.close()
await server?.close()
process.exit(failed ? 1 : 0)
