// Good Settler in a background thread, so the board never waits for it.
import { Engine } from '../../lib/engine.ts'

export type Ask =
  | { id: number; kind: 'load' }
  | { id: number; kind: 'game'; seed: string; actions: number[] }
  | { id: number; kind: 'step'; action: number }
  | { id: number; kind: 'think'; limits: boolean }
  | { id: number; kind: 'review'; seed: string; actions: number[] }
export interface Thought { seat: number; action: number; value: number; top: { action: number; p: number }[] }
export interface Moment extends Thought { at: number; played: number; pPlayed: number; choices: number }

let e: Engine
/** What the model thought in the live game's current position. Each position is thought about once, as in Good Settler's own play. */
let now: Thought | null = null
const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

async function get(url: string, total: number, on: (part: number) => void) {
  const r = await fetch(url)
  if (!r.ok || !r.body) throw new Error(`${url} answered ${r.status}`)
  const out = new Uint8Array(total); let n = 0
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done) break
    if (n + value.length > total) throw new Error('the weights file has the wrong size')
    out.set(value, n); n += value.length; on(n / total)
  }
  if (n !== total) throw new Error('the weights did not arrive complete')
  return out.buffer
}

function thought(slot: number, limits: boolean): Thought {
  const seat = e.actor(slot), legal = e.legalActions(slot), action = e.think(limits, slot), l = e.logits(), value = e.value()
  const max = Math.max(...legal.map((a) => l[a]!)), w = legal.map((a) => Math.exp(l[a]! - max)), sum = w.reduce((a, b) => a + b, 0)
  const top = legal.map((a, i) => ({ action: a, p: w[i]! / sum })).sort((a, b) => b.p - a.p || a.action - b.action)
  return { seat, action, value, top }
}

self.onmessage = async ({ data: m }: MessageEvent<Ask>) => {
  try {
    if (m.kind === 'load') {
      const [module, weights] = await Promise.all([
        WebAssembly.compileStreaming(fetch('/engine/seat-fixed.wasm')),
        get('/engine/good-settler.safetensors', 18241948, (part) => post({ id: m.id, part })),
      ])
      e = new Engine(module); e.loadWeights(weights)
      return post({ id: m.id, ok: true })
    }
    if (m.kind === 'game') {
      // The memory of each seat is part of the game, so a resumed game is thought through again.
      e.reset(m.seed); now = null
      for (const a of m.actions) { e.think(true); e.step(a) }
      return post({ id: m.id, ok: true })
    }
    if (m.kind === 'step') { if (!now) e.think(true); e.step(m.action); now = null; return post({ id: m.id, ok: true }) }
    if (m.kind === 'think') { const t = (now ??= thought(0, m.limits)); return post({ id: m.id, ok: { ...t, top: t.top.slice(0, 4) } }) }
    e.reset(m.seed, 1)
    const out: Moment[] = []
    m.actions.forEach((a, at) => {
      const t = thought(1, true)
      out.push({ ...t, top: t.top.slice(0, 4), at, played: a, pPlayed: t.top.find((x) => x.action === a)?.p ?? 0, choices: t.top.length })
      e.step(a, 1)
      if (at % 40 === 0) post({ id: m.id, part: at / m.actions.length })
    })
    post({ id: m.id, ok: out })
  } catch (err) { post({ id: m.id, error: err instanceof Error ? err.message : String(err) }) }
}
