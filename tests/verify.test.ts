import { describe, expect, it } from 'vitest'
import { load } from '../harness/node.ts'
import { seedOf } from '../lib/engine.ts'
import { playGame } from '../harness/chair.ts'
import { listed, option, position } from '../harness/say.ts'
import { GoodSettler } from '../harness/simple.ts'
import { verify, type Trace } from '../lib/verify.ts'
import { view, winner, tell } from '../lib/view.ts'

const e = load()
/** Seat 0 plays a random legal move, the others are Good Settler. */
function play(seed: string, r = 1): Trace {
  const actions: number[] = []
  e.reset(seed)
  while (!e.done() && actions.length < 6000) {
    let a: number
    if (e.actor() === 0) { const l = e.legalActions(); r = (r * 48271) % 2147483647; a = l[r % l.length]! } else a = e.think(true)
    e.step(a); actions.push(a)
  }
  return { seed, actions }
}
const t = play(seedOf(77))

describe('a game is its seed and its moves', () => {
  it('accepts a real game', () => {
    const v = verify(e, t)
    expect(v).toMatchObject({ ok: true, moves: t.actions.length })
    expect(v.checked).toBeGreaterThan(100)
    expect(Math.max(...v.vp!)).toBeGreaterThanOrEqual(10)
  })
  it('rejects one changed move of a Good Settler', () => {
    e.reset(t.seed)
    for (let i = 0; i < t.actions.length; i++) {
      const l = e.legalActions()
      if (e.actor() !== 0 && l.length > 1 && i > 60) {
        const actions = t.actions.slice(); actions[i] = l.find((x) => x !== t.actions[i])!
        expect(verify(e, { seed: t.seed, actions })).toMatchObject({ ok: false, at: i })
        return
      }
      e.step(t.actions[i]!)
    }
  })
  it('rejects another seed, a missing end, extra moves and junk', () => {
    expect(verify(e, { ...t, seed: seedOf(78) }).ok).toBe(false)
    expect(verify(e, { ...t, actions: t.actions.slice(0, -1) }).ok).toBe(false)
    expect(verify(e, { ...t, actions: [...t.actions, 181] }).ok).toBe(false)
    expect(verify(e, { seed: 'x', actions: [] }).ok).toBe(false)
    expect(verify(e, { seed: t.seed, actions: [1.5] }).ok).toBe(false)
  })
})

describe('the story of a game', () => {
  it('never shows a hidden card and keeps every count right', () => {
    e.reset(t.seed)
    const names = ['You', 'Blue', 'White', 'Plum']
    let lines = 0
    for (const a of t.actions) {
      const before = view(e); e.step(a); const after = view(e)
      const line = tell(before, a, after, names)
      if (line) { lines++; expect(line).not.toMatch(/undefined|NaN|-\d/) }
      if (line && /stole/.test(line)) expect(line).not.toMatch(/stole.*(1 (brick|lumber|wool|grain|ore))/)
      for (const p of after.players) expect(p.resources.reduce((x, y) => x + y, 0)).toBe(p.cards)
      for (let r = 0; r < 5; r++) expect(after.bank[r]! + after.players.reduce((x, p) => x + p.resources[r]!, 0)).toBe(19)
    }
    expect(lines).toBeGreaterThan(50)
    expect(winner(view(e))).toBeGreaterThanOrEqual(0)
  })
})

describe('Good Settler in the chair', () => {
  it('plays exactly what it would play there', async () => {
    const g = await playGame(e, seedOf(840000), new GoodSettler())
    e.reset(g.seed)
    for (const a of g.actions) { expect(e.think(true)).toBe(a); e.step(a) }
    expect(e.done()).toBe(true)
  })
})

describe('what a language model reads', () => {
  it('tells it that its offer was refused, who offers, and how many offers are left', async () => {
    const seen: string[] = []
    let asked = 0
    await playGame(e, seedOf(900002), {
      async decide(d) {
        const free = d.v.flag === 0 && !d.v.setup && d.v.dice > 0, r = d.v.players[0]!.resources.findIndex((c) => c > 0)
        seen.push([position(d.v, d.news), ...listed(d.legal).map((a) => option(d.v, a))].join('\n'))
        const offer = [268 + r, 273 + ((r + 1) % 5), 278]
        if (free && r >= 0 && asked < 6 && d.can(offer)) { asked++; return { moves: offer } }
        return { moves: [d.legal.includes(181) ? 181 : d.legal.includes(280) ? 280 : d.legal[0]!] }
      },
    })
    const all = seen.join('\n=====\n')
    expect(asked).toBe(6)
    expect(all).toMatch(/Since your last decision:.*You offered 1 \w+ for 1 \w+\. (Nobody took the offer|.*would take it)/)
    expect(all).toMatch(/Accept the offer from (Blue|White|Plum) \(\d+ points\)/)
    expect(all).not.toMatch(/undefined|NaN/)
  })
})
