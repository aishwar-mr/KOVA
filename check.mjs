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
// Demo flow: sign in, filter, approve, upload each file type, sensor feed, switch role.
for (const width of [1280, 360]) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: 'reduce' }) // no chart animation in screenshots
  const problems = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
  const expect = (ok, what) => ok || problems.push(what)
  const total = async () => Number((await page.getByTestId('total').textContent()).replaceAll(',', ''))
  const rows = () => page.getByRole('button', { name: 'Approve' }).count()
  const fits = async (view) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow on ${view}`)
  const shot = (name) => page.screenshot({ path: `.screenshots/${width}-${name}.png`, fullPage: true })
  const menu = async () => { if (width < 820) await page.getByRole('button', { name: 'Menu' }).click() }
  const go = async (name) => { await menu(); await page.getByRole('link', { name }).first().click() }
  const importRows = async (count) => {
    await page.getByRole('button', { name: `Import ${count} rows` }).click({ timeout: 15000 })
    await page.getByText(`Imported ${count} rows`).waitFor({ timeout: 3000 })
  }
  try {
    await page.goto(base, { waitUntil: 'networkidle' })
    const advertised = Number((await page.locator('.big').textContent()).split(' ')[0])
    await page.goto(`${base}app/`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Enter plant' }).click()
    await page.getByTestId('total').waitFor()
    const start = await total()
    expect(start === advertised, `landing shows ${advertised}, dashboard ${start}`)
    await fits('dashboard')
    await shot('dashboard')
    await page.getByLabel('Period').selectOption('Financial year')
    expect((await total()) > start * 8, 'financial year filter')
    await page.getByLabel('Period').selectOption('This month')
    await page.getByLabel('Job').selectOption('MAT-CF')
    expect((await total()) < start / 2, 'job filter')
    await page.getByLabel('Job').selectOption('')
    expect((await rows()) === 4, 'expected 4 approvals')

    // Analysis pages: charts actually draw, scopes reconcile with the dashboard, filters carry through.
    const drawn = () => page.locator('canvas').evaluateAll((list) => list.filter((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v)).length)
    await go('Analytics')
    await page.locator('canvas').nth(4).waitFor()
    await page.waitForTimeout(300)
    expect((await drawn()) === 5, `expected 5 drawn charts, got ${await drawn()}`)
    await fits('analytics')
    await shot('analytics')
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('OVN-10')
    await page.getByRole('img', { name: /Monthly output and energy:.* kg wadding, \d+ SCM/ }).waitFor({ timeout: 3000 })
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('')
    await go('ESG · Scopes')
    await page.getByTestId('scope-1').waitFor()
    const scopes = await Promise.all([1, 2, 3].map(async (i) => Number((await page.getByTestId(`scope-${i}`).textContent()).replaceAll(',', ''))))
    expect(Math.abs(scopes[0] + scopes[1] + scopes[2] - start) < 0.2, `scopes ${scopes} do not add to ${start}`)
    await page.waitForTimeout(300)
    expect((await drawn()) === 2, 'ESG charts missing')
    await fits('esg')
    await shot('esg')
    await go('Machine footprint')
    await page.locator('.machine').first().waitFor({ timeout: 3000 })
    expect((await page.locator('.machine').count()) === 10, 'expected 10 machine cards')
    await fits('machines')
    await shot('machines')
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('SPR-04')
    expect((await page.locator('.machine').count()) === 1, 'machine filter ignored')
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('')

    // Product LCA: batches list, a batch detail reconciles, CBAM scope, fingerprint, audit CSV download.
    await go('Product LCA')
    await page.locator('.batches tbody tr').first().waitFor({ timeout: 5000 })
    const batchCount = await page.locator('.batches tbody tr').count()
    expect(batchCount >= 30, `expected >=30 batches, got ${batchCount}`)
    const perUnit = Number(await page.getByTestId('per-unit').textContent())
    expect(perUnit > 0, 'no per-unit footprint')
    await page.getByRole('combobox', { name: 'Product' }).selectOption('P-COIR')
    expect((await page.locator('.batches tbody tr').count()) === 12, 'product filter')
    await page.getByRole('combobox', { name: 'Product' }).selectOption('')
    await page.getByRole('row', { name: /Pocket spring/ }).first().click()
    await page.getByTestId('hash').waitFor({ timeout: 5000 })
    expect((await page.getByTestId('hash').textContent()).length === 64, 'fingerprint not a SHA-256 hex')
    const stageCount = await page.locator('.stage-bar i').count()
    expect(stageCount === 3, `expected 3 stages, got ${stageCount}`)
    await fits('lca')
    await shot('lca')
    const dlPromise = page.waitForEvent('download', { timeout: 5000 })
    await page.getByRole('button', { name: 'Export audit CSV' }).click()
    const download = await dlPromise
    expect(/-audit\.csv$/.test(download.suggestedFilename()), `bad audit filename ${download.suggestedFilename()}`)
    await go('Dashboard')

    // Tracking: movement wakes a tag, a second report raises an alert, withdrawing consent deletes history.
    await go('Tracking')
    await page.locator('.map .leaflet-interactive').first().waitFor({ timeout: 5000 })
    const move = page.getByRole('button', { name: 'Simulate movement' })
    await move.click()
    await page.getByTestId('tag-state').getByText('Motion detected').waitFor({ timeout: 3000 })
    await move.click()
    await page.getByText('has moved to a new position').waitFor({ timeout: 3000 })
    await page.getByRole('link', { name: '1 movement alerts' }).waitFor({ timeout: 3000 })
    await fits('tracking')
    await shot('tracking')
    await page.getByRole('button', { name: /^Withdraw consent/ }).click()
    await page.getByText('No consent: no location is recorded or shown.').waitFor({ timeout: 3000 })
    expect(await move.isDisabled(), 'movement allowed without consent')
    await go('Dashboard')

    await page.getByRole('button', { name: 'Approve' }).first().click()
    const approved = await total()
    expect(approved > start, 'approval did not raise the total')
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByTestId('total').waitFor()
    expect((await rows()) === 3 && (await total()) === approved, 'approval did not persist')

    await go('Data input')
    const picker = page.getByLabel('Choose a file')
    for (const type of ['csv', 'xlsx', 'pdf']) {
      await picker.setInputFiles(`public/data/upload-examples/example.${type}`)
      await page.getByText('4 valid rows, 0 with problems').waitFor({ timeout: 15000 })
      await importRows(4)
    }
    await picker.setInputFiles('public/data/upload-examples/example.csv')
    await page.getByText('0 valid rows, 4 with problems').waitFor({ timeout: 5000 })
    expect(await page.getByRole('button', { name: 'Import 0 rows' }).isDisabled(), 'duplicates importable')
    await picker.setInputFiles({ name: 'broken.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a workbook') })
    await page.getByText('Could not read this input').waitFor({ timeout: 5000 })
    await fits('file upload')
    await shot('upload')

    await page.getByRole('button', { name: 'Sensor feed' }).click()
    await page.getByRole('button', { name: 'Simulate missing readings' }).click()
    await page.getByRole('button', { name: /^Import [1-9]\d* rows/ }).click()
    await page.getByText(/^Imported \d+ rows/).first().waitFor()
    expect(Number(await page.getByTestId('imported-iot').textContent()) > 0, 'no sensor rows')
    expect((await page.getByTestId('imported-manual').textContent()) === '12', 'expected 12 file rows')
    await fits('sensor feed')
    await shot('sensor')

    await go('Dashboard')
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByTestId('total').waitFor()
    expect((await total()) > approved, 'imports did not raise the total after reload')
    await menu()
    await page.getByRole('button', { name: 'Reset demo data' }).click()
    if (width < 820) await menu()
    expect((await total()) === start && (await rows()) === 4, 'reset failed')

    await page.getByRole('button', { name: 'Operator', exact: true }).click()
    expect((await rows()) === 0, 'operator can approve')
    await go('My machines')
    await page.locator('.machine').first().waitFor({ timeout: 3000 })
    await go('Enter data')
    await page.getByRole('heading', { name: 'Manual entry' }).waitFor({ timeout: 3000 })
    expect((await page.getByLabel('Choose a file').count()) === 0, 'operator can upload')
    const send = page.getByRole('button', { name: 'Submit for approval' })
    await send.click()
    await page.getByRole('alert').getByText('quantity is empty').waitFor({ timeout: 3000 })
    await page.getByRole('button', { name: /^Fill the first/ }).click()
    await page.getByLabel(/^Quantity/).fill('1000')
    await page.getByLabel(/^Output/).fill('100')
    expect(Number(await page.getByTestId('estimate').textContent()) > 0, 'no live estimate')
    await page.getByText('far from the benchmark').waitFor({ timeout: 3000 })
    await fits('manual entry')
    await shot('entry')
    await send.click()
    await page.getByText('Submitted for approval.').waitFor({ timeout: 3000 })
    expect((await page.locator('.state.pending').count()) >= 1, 'submission not listed')
    await go('Shift overview')
    expect((await total()) === start, 'unapproved entry changed the total')
    await page.getByRole('button', { name: 'Admin', exact: true }).click()
    await go('Approvals')
    await page.reload({ waitUntil: 'networkidle' })
    const waiting = async () => Number(await page.getByTestId('pending').textContent())
    await page.getByTestId('pending').waitFor()
    expect((await waiting()) === 5, `expected 5 pending, got ${await waiting()}`)
    await fits('approvals')
    await shot('approvals')
    await page.getByRole('button', { name: /^Approve .*1,000/ }).click()
    await page.getByRole('button', { name: /^Reject / }).first().click()
    expect((await waiting()) === 3, 'queue did not shrink')
    expect((await page.locator('.state.approved').count()) === 1 && (await page.locator('.state.rejected').count()) === 1, 'history wrong')
    await go('Dashboard')
    expect((await total()) > start, 'approved entry did not raise the total')
    await go('Data input')
    await page.getByRole('button', { name: 'Manual entry' }).click()
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('PLANT')
    await page.getByLabel(/^Activity/).selectOption('steel_wire')
    await page.getByLabel(/^Quantity/).fill('500')
    expect((await page.getByTestId('estimate').textContent()) === '1.15', 'plant-level estimate wrong')
    await page.getByLabel('Shift').selectOption('')
    await page.getByLabel(/reference/).fill('BILL-1')
    await send.click()
    await page.getByText('Submitted for approval.').waitFor({ timeout: 3000 })
    await menu()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('button', { name: 'Enter plant' }).waitFor({ timeout: 3000 })
  } catch (e) {
    problems.push(e.message.split('\n').slice(0, 4).join(' | '))
    await shot('failure')
  }
  console.log(width, 'demo flow', problems.length ? problems : 'ok')
  failed ||= problems.length > 0
  await page.close()
}

await browser.close()
await server?.close()
process.exit(failed ? 1 : 0)
