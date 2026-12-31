// node tests/uat/shot.mjs <url> <out.png> [width] [height] [js to run]
import { chromium, webkit } from 'playwright-core'
const [url, out, w = '1360', h = '860', js] = process.argv.slice(2)
const b = await (process.env.ENGINE === 'webkit' ? webkit.launch() : chromium.launch())
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 })
p.on('console', (m) => m.type() === 'error' && console.log('console', m.text())); p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(url); await p.waitForTimeout(2500)
if (js) { console.log(await p.evaluate(js)); await p.waitForTimeout(800) }
await p.screenshot({ path: out }); await b.close()
