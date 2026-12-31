// Plays a whole game by clicking the page, the way a person would.
//   ENGINE=chromium|webkit node tests/uat/play.mjs <url> [phone] [shots dir]
import { mkdirSync } from 'node:fs'
import * as pw from 'playwright-core'
const [url = 'http://localhost:5251/', size = 'desk', dir = ''] = process.argv.slice(2)
const phone = size === 'phone', kind = process.env.ENGINE ?? 'chromium'
const b = await pw[kind].launch()
const c = await b.newContext(phone ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: kind === 'chromium', deviceScaleFactor: 2 } : { viewport: { width: 1360, height: 860 } })
const p = await c.newPage(), errors = []
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); p.on('dialog', (d) => d.accept())
if (dir) mkdirSync(dir, { recursive: true })
const seen = new Set(), shot = async (name) => { if (dir && !seen.has(name)) await p.screenshot({ path: `${dir}/${size}-${name}.png` }); seen.add(name) }
await p.goto(url); await p.getByText('Fast opponents').click()
let r = 7; const rnd = (n) => (r = (r * 48271) % 2147483647) % n
const click = async (l) => { const n = await l.count(); if (!n) return false; const t = l.nth(rnd(n)); try { await (phone ? t.tap({ timeout: 1500 }) : t.click({ timeout: 1500 })); return true } catch (e) { errors.push('click: ' + (e.message.match(/(waiting for locator.*|<[^>]{0,80}.*intercepts pointer events|element is not [a-z]+|detached[^\n]*)/g) ?? [e.message.slice(0, 200)]).slice(0, 3).join(' || ').slice(0, 330)); return false } }
const btn = (name) => p.locator('.side button:enabled').filter({ hasText: name })
const did = {}; const count = (k) => { did[k] = (did[k] ?? 0) + 1 }
const t0 = Date.now(); let turnSteps = 0, tradeTried = false
while (Date.now() - t0 < 400000) {
  const say = (await p.locator('.say').textContent().catch(() => '')) ?? ''
  if (/won/.test(say)) break
  if (/thinking|on its way|looking|discarding\.|discarding$/.test(say)) { await p.waitForTimeout(25); continue }
  if (/Place a settlement|road next|yellow|free road|Move the robber/.test(say)) { await shot(say.slice(0, 12).replace(/\W/g, '')); if (await click(p.locator('.spot'))) count(say.slice(0, 14)); continue }
  if (/so discard/.test(say)) {
    await shot('discard')
    for (let i = 0; i < 12 && !(await p.locator('.moves .main:enabled').count()); i++) await click(p.locator('button.card:enabled'))
    if (await click(p.locator('.moves .main:enabled'))) count('discard'); continue
  }
  if (/steal from/.test(say)) { await shot('steal'); if (await click(p.locator('.moves .main'))) count('steal'); continue }
  if (/offers you/.test(say)) { await shot('offer'); if (await click(rnd(2) && (await btn('Take it').count()) ? btn('Take it') : btn('No thanks'))) count('answer'); continue }
  if (/said yes/.test(say)) { await shot('partner'); if (await click(btn('Trade with'))) count('partner'); continue }
  if (/Roll the dice/.test(say)) { tradeTried = false; turnSteps = 0; const k = btn('Play knight'); if ((await k.count()) && rnd(2)) { if (await click(k)) count('knight') } else if (await click(btn('Roll the dice'))) count('roll'); continue }
  if (/You rolled/.test(say)) {
    if (!seen.has('hint') && (await btn('What would').count())) { await click(btn('What would')); await p.waitForTimeout(100); await shot('hint') }
    if (++turnSteps > 14) { await click(btn('End turn')); continue }
    if (await p.locator('.pairs button').count()) { await shot('dev'); if (await click(p.locator('.pairs button'))) count('dev pick'); continue }
    let done = false
    for (const name of ['City', 'Settlement', 'Play road building', 'Play year', 'Play monopoly', 'Dev card', 'Road']) if ((await btn(name).count()) && (name !== 'Road' || rnd(3) === 0)) { if (await click(btn(name))) { count(name); done = true; break } }
    if (done) continue
    if (!tradeTried && (await btn(/^Trade$/).count())) {
      tradeTried = true; await click(btn(/^Trade$/))
      const more = p.locator('.panel .row'); await click(more.nth(0).locator('button:enabled').filter({ hasText: '+' })); await click(more.nth(1).locator('button:enabled').filter({ hasText: '+' })); await shot('trade')
      if ((await btn('Offer it').count()) && (await click(btn('Offer it')))) count('offer'); else await click(btn(/^Trade$/))
      continue
    }
    if (await click(btn('End turn'))) count('end'); continue
  }
  await p.waitForTimeout(30)
}
await shot('end'); const say = await p.locator('.say').textContent()
console.log(kind, size, `${((Date.now() - t0) / 1000).toFixed(0)}s`, say, JSON.stringify(did))
if (await btn('Add this game').count()) { await click(btn('Add this game')); await p.locator('.end p', { hasText: /Checked|stopped|reached|problem/ }).waitFor({ timeout: 60000 }); console.log(await p.locator('.end p').textContent()); await p.reload(); await btn('Add this game').waitFor(); await click(btn('Add this game')); await p.locator('.end p', { hasText: /already|problem|reached/ }).waitFor({ timeout: 60000 }); console.log('again after a reload:', await p.locator('.end p').textContent()) }
await click(btn('See where it turned')); await p.locator('.chart').waitFor({ timeout: 60000 }); await p.waitForTimeout(400); await shot('review')
await p.evaluate(() => scrollTo(0, 500)); if (phone) await shot('review2'); console.log((await p.locator('.side p').allTextContents()).join(' | '))
const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); console.log('sideways scroll', wide, 'errors', errors)
await b.close()
