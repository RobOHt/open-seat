// The picture for links to the page.   node tests/uat/preview.mjs <url of a replay> <move> <out.png>
import { chromium } from 'playwright-core'
const [url, move, out] = process.argv.slice(2)
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
await p.goto(url); await p.locator('.tape input').waitFor()
await p.evaluate((m) => { const i = document.querySelector('.tape input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, m); i.dispatchEvent(new Event('input', { bubbles: true })) }, move)
await p.waitForTimeout(400)
await p.evaluate(() => {
  const board = document.querySelector('.stage .board').outerHTML
  document.body.innerHTML = `<div style="width:1200px;height:630px;background:radial-gradient(circle at 72% 50%,#17818c 0,#0b5a66 46%,#084650 100%);display:grid;grid-template-columns:470px 1fr;align-items:center;color:#fff"><div style="padding-left:64px"><div style="font-size:76px;font-weight:800;line-height:1">Open Seat</div><div style="font-size:33px;line-height:1.25;margin-top:22px">One chair against three copies of Good Settler. It runs in your browser.</div></div><div style="padding:8px 20px">${board}</div></div>`
  document.querySelector('.board').style.maxHeight = '612px'
})
await p.screenshot({ path: out }); await b.close()
