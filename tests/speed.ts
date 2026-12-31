import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Engine, seedOf } from '../lib/engine.ts'
const root = new URL('..', import.meta.url).pathname
const v = process.argv[2] ?? 'fixed', limits = process.argv[3] === 'online', first = +(process.argv[4] ?? 0), games = +(process.argv[5] ?? 3)
const e = new Engine(new WebAssembly.Module(readFileSync(`${root}web/public/engine/seat-${v}.wasm`)))
const w = readFileSync(`${root}weights/model.safetensors`); e.loadWeights(w.buffer.slice(w.byteOffset, w.byteOffset + w.length) as ArrayBuffer)
const h = createHash('sha256'); let n = 0; const t = performance.now()
for (let g = 0; g < games; g++) { e.reset(seedOf(first + g)); while (!e.done()) { const a = e.think(limits); h.update(Buffer.from(new Float32Array([a, e.value()]).buffer)); h.update(Buffer.from(e.logits().buffer)); e.step(a); n++ } }
console.log(`wasm ${v} ${process.argv[3]}: ${n} moves, ${((performance.now() - t) / n).toFixed(2)} ms each, ${h.digest('hex').slice(0, 24)}`)
