// Headless check. `npm run check` tests the built site; `npm run check -- <url>` tests a deployed one.
import { mkdirSync, readFileSync } from 'node:fs'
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
      if (hero && getComputedStyle(hero).backgroundColor !== 'rgb(29, 26, 24)') out.push('hero lost its dark background')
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
  // The wrong-password and AI-down checks fail on purpose; anything else is a problem.
  const planned = (text) => /\/auth\/v1\/token|\/functions\/v1\/ai|Bad Request|Service Unavailable/.test(text)
  page.on('console', (m) => m.type() === 'error' && !planned(m.text()) && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('response', (r) => r.status() >= 400 && !planned(r.url()) && problems.push(`${r.status()} ${r.url()}`))
  const expect = (ok, what) => ok || problems.push(what)
  const total = async () => Number((await page.getByTestId('total').textContent()).replaceAll(',', ''))
  const exact = async () => Number(await page.getByTestId('total').getAttribute('data-exact'))
  const rows = () => page.getByRole('button', { name: 'Approve' }).count()

  // Supabase is mocked: sign-in, profiles and the AI function. Real accounts are never used by the check.
  const ROLES = { 'joe@kova.com': 'admin', 'mf@kova.com': 'manufacturer', 'op@kova.com': 'operator' }
  let aiDown = false
  const aiCalls = []
  const db = { approved: [], queue: [], events: [] } // stands in for the shared database, so entries cross "browsers"
  await page.route('**/auth/v1/token*', async (route) => {
    const { email, password } = route.request().postDataJSON()
    if (!ROLES[email] || password !== 'secret') return route.fulfill({ status: 400, json: { error: 'invalid_grant' } })
    route.fulfill({ json: { access_token: `tok:${email}`, refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email } } })
  })
  await page.route('**/rest/v1/profiles*', (route) => route.fulfill({ json: [{ role: ROLES[route.request().headers().authorization?.replace('Bearer tok:', '')] }] }))
  await page.route('**/rest/v1/unit_events*', (route) => {
    const serial = decodeURIComponent(new URL(route.request().url()).searchParams.get('serial')?.replace('eq.', '') ?? '')
    route.fulfill({ json: db.events.filter((e) => e.serial === serial) })
  })
  await page.route('**/functions/v1/ai', async (route) => {
    const body = route.request().postDataJSON()
    aiCalls.push({ auth: route.request().headers().authorization, mode: body.mode })
    const email = route.request().headers().authorization?.replace('Bearer tok:', '')
    const who = email?.split('@')[0]
    if (body.mode === 'record') { for (const r of body.rows) db.approved.push(r); return route.fulfill({ json: { saved: body.rows.length } }) }
    if (body.mode === 'event') { db.events.push({ serial: body.event.serial, type: body.event.type, at: body.event.at, note: body.event.note || null }); return route.fulfill({ json: { saved: 1 } }) }
    if (body.mode === 'submit') {
      const ref = body.row.ref || `${body.row.date}|${body.row.asset_id}`
      if (db.queue.some((e) => e.row.ref === ref && e.status !== 'rejected')) return route.fulfill({ status: 409, json: { error: 'This reading was already submitted.' } })
      if (ROLES[email] === 'admin') { db.approved.push({ ...body.row, ref }); return route.fulfill({ json: { saved: 1 } }) } // admin entries are approved at once
      db.queue.push({ id: db.queue.length + 1, by: who, at: '2026-12-09 12:00', row: { ...body.row, ref }, status: 'pending' })
      return route.fulfill({ json: { saved: 1 } })
    }
    if (body.mode === 'ledger') return route.fulfill({ json: { approved: [...db.approved, ...db.queue.filter((e) => e.status === 'approved').map((e) => e.row)], queue: ROLES[email] === 'manufacturer' ? [] : db.queue.filter((e) => ROLES[email] === 'admin' || e.by === who) } })
    if (body.mode === 'reset') { db.approved.length = 0; db.queue.length = 0; return route.fulfill({ json: { reset: true } }) }
    if (body.mode === 'decide') { const e = db.queue.find((x) => x.id === body.id && x.status === 'pending'); if (!e) return route.fulfill({ status: 409, json: { error: 'Already decided' } }); e.status = body.status; return route.fulfill({ json: { decided: e.id } }) }
    if (aiDown) return route.fulfill({ status: 503, json: { error: 'all_models_failed' } })
    const sources = [{ id: 'bee-compressor-leak', publisher: 'BEE', source_title: 'Checklist', year: 'n.d.', locator: 'Compressed air', url: 'https://example.org/bee' }]
    route.fulfill({ json: { answer: body.mode === 'ask' ? 'Check the stitching line first [S1].' : 'Overview of the month. 1. Fix the oven [S1].', sources, cached: false, rounds: 2, flagged: false, models: ['groq', 'gemini'] } })
  })
  page.on('dialog', (d) => d.accept())
  const as = async (email, password = 'secret') => {
    const out = page.getByRole('button', { name: 'Sign out', includeHidden: true })
    if (await out.count()) { if (!(await out.isVisible())) await menu(); await out.click() }
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    if (password === 'secret') {
      await page.getByRole('button', { name: 'Sign out', includeHidden: true }).waitFor({ state: 'attached', timeout: 5000 })
      const toggle = page.getByRole('button', { name: 'Menu' })
      if (width < 820 && (await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click() // keep the menu closed, as after a fresh load
    }
  }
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
    // Real sign-in: a wrong password is refused, the right one lands on the dashboard.
    await as('joe@kova.com', 'wrong')
    await page.getByRole('alert').waitFor({ timeout: 3000 })
    await as('joe@kova.com')
    await page.getByTestId('total').waitFor()
    const start = await total()
    const startExact = await exact()
    expect(start === advertised, `landing shows ${advertised}, dashboard ${start}`)
    await fits('dashboard')
    await shot('dashboard')
    await page.getByLabel('Period').selectOption('Financial year')
    expect((await total()) > start * 8, 'financial year filter')
    await page.getByText('Carbon by product').waitFor()
    await page.locator('canvas').first().waitFor({ timeout: 3000 })
    await page.getByLabel('Period').selectOption('This month')
    await page.getByText('More filters').click()
    await page.getByLabel('Job').selectOption('MAT-CF')
    expect((await total()) < start / 2, 'job filter')
    await page.getByLabel('Job').selectOption('')
    expect((await rows()) === 4, 'expected 4 approvals')

    // Analysis pages: charts actually draw, scopes reconcile with the dashboard, filters carry through.
    const drawn = () => page.locator('canvas').evaluateAll((list) => list.filter((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v)).length)
    await go('Analytics')
    await page.locator('canvas').nth(3).waitFor()
    await page.waitForTimeout(300)
    expect((await drawn()) === 4, `expected 4 drawn charts, got ${await drawn()}`)
    await fits('analytics')
    await shot('analytics')
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('OVN-10')
    await page.getByRole('img', { name: /Monthly output and energy:.* kg wadding, \d+ SCM/ }).waitFor({ timeout: 3000 })
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('')
    await go('ESG · Scopes')
    await page.getByTestId('scope-1').waitFor()
    const scopes = await Promise.all([1, 2, 3].map(async (i) => Number((await page.getByTestId(`scope-${i}`).textContent()).replaceAll(',', ''))))
    expect(Math.abs(scopes[0] + scopes[1] - start) < 0.2, `scopes 1+2 ${scopes} do not add to ${start}`)
    expect(scopes[2] > start, 'scope 3 is missing')
    await page.waitForTimeout(300)
    expect((await drawn()) === 3, 'ESG charts missing')
    await page.getByTestId('brsr').waitFor()
    expect(parseInt(await page.getByTestId('explained').textContent()) > 80, 'sub-meters should explain most of the main meter')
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
    expect((await page.locator('.batches tbody tr').count()) === 8, 'batch list shows the first 8')
    await page.getByRole('button', { name: /Show all/ }).first().click()
    const batchCount = await page.locator('.batches tbody tr').count()
    expect(batchCount >= 30, `expected >=30 batches, got ${batchCount}`)
    const perUnit = Number(await page.getByTestId('per-unit').textContent())
    expect(perUnit > 0, 'no per-unit footprint')
    await page.getByRole('combobox', { name: 'Product' }).selectOption('P-COIR')
    expect((await page.locator('.batches tbody tr').count()) === 12 || (await page.locator('.batches tbody tr').count()) === 8, 'product filter')
    await page.getByRole('combobox', { name: 'Product' }).selectOption('')
    await page.getByRole('row', { name: /Pocket spring/ }).first().click()
    await page.getByText('Technical details').click()
    await page.getByTestId('hash').waitFor({ timeout: 5000 })
    expect((await page.getByTestId('hash').textContent()).length === 64, 'fingerprint not a SHA-256 hex')
    await page.getByTestId('flow').waitFor({ timeout: 3000 })
    expect((await page.getByTestId('flow').textContent()).includes('Returned material'), 'no circularity block')
    const stageCount = await page.locator('.stage-bar i').count()
    expect(stageCount === 3, `expected 3 stages, got ${stageCount}`)
    await fits('lca')
    await shot('lca')
    const dlPromise = page.waitForEvent('download', { timeout: 5000 })
    await page.getByRole('button', { name: 'Export audit CSV' }).click()
    const download = await dlPromise
    expect(/-audit\.csv$/.test(download.suggestedFilename()), `bad audit filename ${download.suggestedFilename()}`)
    await go('Dashboard')

    await go('Process view')
    await page.locator('details.stage').first().waitFor({ timeout: 5000 })
    await page.locator('details.stage summary').filter({ hasText: 'Foaming' }).click()
    await page.getByText('Toluene diisocyanate').waitFor({ timeout: 3000 })
    await fits('process')
    await shot('process')

    await go('Energy audit')
    await page.getByTestId('audit-kwh').waitFor({ timeout: 5000 })
    expect(Number(await page.getByTestId('findings-count').textContent()) > 0, 'no audit findings')
    await page.locator('.audit-table tbody tr').first().waitFor()
    await fits('audit')
    await shot('audit')
    await page.emulateMedia({ media: 'print' })
    expect(!(await page.locator('.rail').isVisible()) && (await page.locator('.print-head').isVisible()), 'print layout')
    await page.emulateMedia({ media: 'screen' })

    // AI feedback: summary and ask answer from the (mocked) backend with the signed-in token; a 503 shows the offline findings.
    await go('AI feedback')
    await page.getByTestId('ai-findings').waitFor()
    await page.getByRole('button', { name: 'Write the summary' }).click()
    await page.getByTestId('ai-answer').waitFor({ timeout: 5000 })
    expect((await page.getByTestId('ai-answer').textContent()).includes('Fix the oven'), 'no AI summary')
    expect((await page.getByRole('link', { name: /BEE, Checklist/ }).count()) === 1, 'citation not shown')
    expect(aiCalls.at(-1).auth === 'Bearer tok:joe@kova.com', 'AI call not signed in')
    await page.getByRole('tab', { name: 'Ask a question' }).click()
    await page.getByLabel('Question').fill('Which process first?')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await page.getByTestId('ai-answer').waitFor({ timeout: 5000 })
    expect((await page.getByTestId('ai-answer').textContent()).includes('stitching'), 'no AI answer')
    await fits('ai')
    await shot('ai')
    aiDown = true
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await page.getByRole('alert').getByText('unavailable').waitFor({ timeout: 5000 })
    await page.getByRole('tab', { name: 'Summary and recommendations' }).click()
    await page.getByRole('button', { name: 'Write the summary' }).click()
    await page.getByRole('alert').getByText('findings below come from the readings alone').waitFor({ timeout: 5000 })
    expect((await page.getByTestId('ai-findings').locator('li').count()) > 0, 'offline findings missing')
    aiDown = false

    // Tracking: movement wakes a tag, a second report raises an alert, withdrawing consent deletes history.
    await go('Tracking')
    await page.locator('.map .leaflet-interactive').first().waitFor({ timeout: 5000 })
    const move = page.getByRole('button', { name: 'Simulate movement' })
    await move.click()
    await page.getByTestId('tag-state').getByText('Motion detected').waitFor({ timeout: 3000 })
    await move.click()
    await page.getByText('has moved to a new position').waitFor({ timeout: 3000 })
    await page.getByRole('link', { name: '1 movement alert' }).waitFor({ timeout: 3000 })
    await fits('tracking')
    await shot('tracking')
    expect((await page.getByTestId('consent-line').textContent()).includes('Opted in'), 'consent record missing')
    // a pasted device report adds a position; an opted-out mattress discards it
    await page.getByText('Add a device report').click()
    await page.getByRole('button', { name: 'Fill an example' }).click()
    await page.getByRole('button', { name: 'Add report' }).click()
    await page.getByText('New position reported (device report)').waitFor({ timeout: 3000 })
    // the mattress with the real tag: the same button asks the local helper (mocked, so no Google account or board)
    await page.route('http://127.0.0.1:8765/locate', (r) => r.fulfill({ json: { lat: 18.6, lng: 73.8, at: Date.now() - 60000, link: 'https://www.google.com/maps/search/?api=1&query=18.6,73.8' }, headers: { 'access-control-allow-origin': '*' } }))
    const sampleRow = page.locator('tr[aria-selected="true"]')
    const sampleSerial = (await sampleRow.locator('th').evaluate((el) => el.firstChild.textContent)).trim()
    await page.locator('table.tracked tbody tr', { hasText: 'Real ESP32 tag' }).click()
    await move.click()
    await page.getByTestId('live-report').getByRole('link', { name: 'Open in Google Maps' }).waitFor({ timeout: 3000 })
    await page.getByText('New position reported (device report)').waitFor({ timeout: 3000 })
    await page.locator('table.tracked tbody tr', { hasText: sampleSerial }).click()
    await page.getByRole('button', { name: /^Record opt-out/ }).click()
    await page.getByText('Not opted in: no location is recorded or shown.').waitFor({ timeout: 3000 })
    expect(await move.isDisabled(), 'movement allowed without consent')
    await page.getByRole('button', { name: 'Fill an example' }).click()
    await page.getByRole('button', { name: 'Add report' }).click()
    await page.getByText('has not opted in, so the report is discarded').waitFor({ timeout: 3000 })
    await page.getByRole('button', { name: 'Record opt-in' }).click()
    await go('Dashboard')

    // Passport: admin sees both QR codes; the public URL works signed out and hides the full record.
    await go('Passport')
    await page.locator('.qr svg').nth(1).waitFor({ timeout: 5000 })
    expect((await page.locator('.qr svg').count()) === 2, 'expected two QR codes')
    await page.getByText('Bill of materials').waitFor()
    await page.getByTestId('passport-consent').waitFor({ timeout: 3000 })
    await fits('passport')
    await shot('passport')
    const serial = await page.getByLabel('Serial').inputValue()
    // Living passport: admin records a lifecycle event; it joins the life story and reaches the public view.
    await page.getByText('Made in the plant').waitFor({ timeout: 3000 })
    await page.getByLabel('Event').selectOption('repaired')
    await page.getByLabel('Note').fill('Cover zip replaced')
    await page.getByRole('button', { name: 'Record event' }).click()
    await page.getByText('Cover zip replaced').waitFor({ timeout: 3000 })
    expect(aiCalls.some((c) => c.mode === 'event'), 'lifecycle event was not saved')
    // End of life: marking collected produces the material passport handed to the recycler.
    expect((await page.getByRole('heading', { name: /Material passport/ }).count()) === 0, 'material passport shows before collection')
    await page.getByLabel('Event').selectOption('collected')
    await page.getByRole('button', { name: 'Record event' }).click()
    await page.getByRole('heading', { name: /Material passport/ }).waitFor({ timeout: 3000 })
    // Scan the QR codes as a phone would: draw each one, decode it, and open what it points to.
    await page.addScriptTag({ path: 'node_modules/jsqr/dist/jsQR.js' })
    const scanned = await page.evaluate(async () => {
      const read = async (svg) => {
        const img = new Image()
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 600
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 600, 600); ctx.drawImage(img, 0, 0, 600, 600)
        return jsQR(ctx.getImageData(0, 0, 600, 600).data, 600, 600)?.data
      }
      return Promise.all([...document.querySelectorAll('.qr svg')].map(read))
    })
    expect(scanned[0]?.endsWith(`#/p/${serial}`) && scanned[1]?.endsWith(`#/passport/${serial}`), `QR codes decode to ${scanned}`)
    // Save the label: PDF with both codes, and each code alone as PNG and SVG.
    const grab = async (name) => { const wait = page.waitForEvent('download', { timeout: 5000 }); await page.getByRole('button', { name, exact: true }).first().click(); const d = await wait; return [d.suggestedFilename(), readFileSync(await d.path())] }
    const [pdfName, pdf] = await grab('Save label as PDF')
    expect(pdfName === `${serial}-label.pdf` && pdf.subarray(0, 5).toString() === '%PDF-', 'label PDF download')
    const [pngName, png] = await grab('PNG')
    expect(pngName.endsWith('.png') && png.subarray(1, 4).toString() === 'PNG', 'QR PNG download')
    const [svgName, svg] = await grab('SVG')
    expect(svgName.endsWith('.svg') && svg.toString().includes('<svg'), 'QR SVG download')
    const pub = await browser.newPage({ viewport: { width, height: 800 } })
    await pub.goto(scanned[0], { waitUntil: 'networkidle' })
    await pub.getByText('Flammability (FR)').waitFor({ timeout: 5000 })
    expect((await pub.getByText('Spare parts').count()) > 0 && (await pub.getByText('Repairability').count()) > 0, 'consumer view missing spare parts / repairability')
    expect((await pub.getByText('Bill of materials').count()) === 0 && (await pub.getByText('BIS licence').count()) === 0, 'consumer view leaks full record')
    expect(await pub.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow on consumer passport')
    // Machine-readable passport: the page carries valid schema.org Product JSON-LD with the serial.
    const ld = await pub.evaluate(() => { const el = document.querySelector('script[type="application/ld+json"]'); return el ? JSON.parse(el.textContent) : null })
    expect(ld?.['@type'] === 'Product' && ld.serialNumber === serial && Array.isArray(ld.additionalProperty), 'consumer page missing valid JSON-LD')
    await pub.getByTestId('fingerprint').waitFor({ timeout: 5000 })
    expect(/[0-9a-f]{16}/.test(await pub.getByTestId('fingerprint').textContent()), 'consumer page missing data fingerprint')
    await pub.screenshot({ path: `.screenshots/${width}-consumer.png`, fullPage: true })
    await pub.close()
    // Manufacturer: manufacturing pages and the full passport, but no dashboard, approvals or consent record.
    await as('mf@kova.com')
    await menu()
    expect((await page.getByRole('link', { name: 'Process view' }).count()) > 0 && (await page.getByRole('link', { name: 'Approvals' }).count()) === 0, 'manufacturer navigation')
    if (width < 820) await menu()
    await go('Passport')
    await page.getByText('Bill of materials').waitFor({ timeout: 5000 })
    expect((await page.getByTestId('passport-consent').count()) === 0, 'manufacturer sees consent')
    await as('joe@kova.com')
    await go('Dashboard')

    await page.getByRole('button', { name: 'Approve' }).first().click()
    const approved = await exact()
    expect(aiCalls.some((c) => c.mode === 'record' && c.auth === 'Bearer tok:joe@kova.com'), 'approval was not saved to the database')
    expect(approved > startExact, 'approval did not raise the total')
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByTestId('total').waitFor()
    expect((await rows()) === 3 && (await exact()) === approved, 'approval did not persist')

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
    expect((await exact()) > approved, 'imports did not raise the total after reload')
    await menu()
    await page.getByRole('button', { name: 'Reset demo data' }).click()
    if (width < 820) await menu()
    for (let i = 0; i < 30 && (await rows()) !== 4; i++) await page.waitForTimeout(100) // reset also clears the shared database first
    expect((await total()) === start && (await rows()) === 4, 'reset failed')

    await as('op@kova.com')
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
    // Cross-browser: the admin signs in on a "different browser" (no saved state), and still sees the operator's entry from the database.
    await page.evaluate(() => { localStorage.removeItem('karbon-demo'); localStorage.removeItem('kova-auth') })
    await page.reload({ waitUntil: 'networkidle' })
    await as('joe@kova.com')
    await go('Approvals')
    await page.getByTestId('pending').waitFor()
    for (let i = 0; i < 30 && (await page.getByTestId('pending').textContent()) !== '5'; i++) await page.waitForTimeout(100)
    expect((await page.getByTestId('pending').textContent()) === '5', 'operator entry not visible to the admin from another browser')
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
    expect((await exact()) > startExact, 'approved entry did not raise the total')
    await go('Data input')
    await page.getByRole('button', { name: 'Manual entry' }).click()
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption('PLANT')
    await page.getByLabel(/^Activity/).selectOption('steel_wire')
    await page.getByLabel(/^Quantity/).fill('500')
    expect((await page.getByTestId('estimate').textContent()) === '1.15', 'plant-level estimate wrong')
    if (!(await page.getByLabel('Shift').isVisible())) await page.getByText('More filters').click()
    await page.getByLabel('Shift').selectOption('')
    await page.getByLabel(/reference/).fill('BILL-1')
    // Admin entry is approved at once, not queued for approval.
    await page.getByRole('button', { name: 'Add reading' }).click()
    await page.getByText('Added to the plant readings.').waitFor({ timeout: 3000 })
    await go('Approvals')
    expect((await waiting()) === 3, 'admin manual entry should not create a pending item')
    await menu()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor({ timeout: 3000 })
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
