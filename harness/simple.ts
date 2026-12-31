// Players without a language model, for scale.
//   node harness/simple.ts <random|greedy|good-settler> <first seed> <games>
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Engine } from '../lib/engine.ts'
import { seedOf } from '../lib/engine.ts'
import { A, FLAG, rate, type View } from '../lib/view.ts'
import { playGame, type Decision, type Player } from './chair.ts'
import { load, root } from './node.ts'
import { pips, reach } from './say.ts'
import { NODE_HEXES, EDGE_NODES, NODE_EDGES } from '../lib/topology.ts'

export class Random implements Player {
  private r: number
  constructor(seed: number) { this.r = (seed % 2147483646) + 1 }
  async decide(d: Decision) { this.r = (this.r * 48271) % 2147483647; return { moves: [d.legal[this.r % d.legal.length]!] } }
}
/** Has to think at forced moves too, or its memory of the game is not the one Good Settler has. */
export class GoodSettler implements Player {
  async decide(d: Decision) { return { moves: [d.engine.think(true)] } }
  forced(e: Engine) { e.think(true) }
}

/** The dumbest sensible rules: the spot with the most pips, then city, settlement, card, road. Never offers a trade. */
export class Greedy implements Player {
  async decide({ v, legal }: Decision) {
    const has = (a: number) => legal.includes(a), pick = (from: number, n: number) => legal.filter((a) => a >= from && a < from + n)
    const best = (l: number[], f: (a: number) => number) => l.reduce((x, y) => (f(y) > f(x) ? y : x))
    const me = v.players[0]!, one = (a: number) => ({ moves: [a] })
    if (v.flag === FLAG.discard) return one(best(pick(A.discard, 5), (a) => me.resources[a - A.discard]!))
    if (v.flag === FLAG.robber) return one(best(pick(A.robber, 19), (a) => blocked(v, a - A.robber)))
    if (v.flag === FLAG.steal) return one(best(pick(A.steal, 3), (a) => v.players[a - A.steal + 1]!.publicVp))
    if (v.flag === FLAG.trade) return one(has(A.decline) ? A.decline : A.cancel)
    const roads = pick(A.road, 72), road = (l: number[]) => best(l, (a) => { const far = reach(v, 0), ends = EDGE_NODES[a - A.road]!; const to = (far.get(ends[0]) ?? 9) <= (far.get(ends[1]) ?? 9) ? ends[1] : ends[0]; return Math.max(value(v, to), ...NODE_EDGES[to]!.map((e) => value(v, EDGE_NODES[e]!.find((n) => n !== to)!) - 2)) })
    const spots = pick(A.settle, 54), cities = pick(A.city, 54)
    if (v.setup) return one(spots.length ? best(spots, (a) => pips(v, a)) : road(roads))
    if (v.flag === FLAG.freeRoad) return one(road(roads))
    if (v.dice === 0) return one(has(A.knight) && NODE_HEXES.some((h, n) => v.nodes[n]!.owner === 0 && h.includes(v.robber)) ? A.knight : A.roll)
    if (cities.length) return one(best(cities, (a) => pips(v, a - A.city)))
    if (spots.length) return one(best(spots, (a) => pips(v, a)))
    if (has(A.buy)) return one(A.buy)
    if (has(A.roadBuilding)) return one(A.roadBuilding)
    // Swap a surplus at the bank for a card a city or a settlement still needs.
    const need = me.settlementsLeft < 5 && me.citiesLeft ? [0, 0, 0, 2, 3] : [1, 1, 1, 1, 0]
    for (let g = 0; g < 5; g++) if (me.resources[g]! - need[g]! >= rate(me, g)) for (let w = 0; w < 5; w++) if (me.resources[w]! < need[w]! && has(A.bank + 5 * g + w)) return one(A.bank + 5 * g + w)
    const reached = [...reach(v, 0)].some(([n, d]) => d === 0 && value(v, n) > 0)
    if (roads.length && !reached && me.roadsLeft > 2) return one(road(roads))
    return one(A.end)
  }
}
const value = (v: View, n: number) => (v.nodes[n]!.owner < 0 && NODE_EDGES[n]!.every((e) => v.nodes[EDGE_NODES[e]!.find((x) => x !== n)!]!.owner < 0) ? pips(v, n) : 0)
const blocked = (v: View, h: number) => v.nodes.reduce((s, n, i) => (n.owner >= 0 && NODE_HEXES[i]!.includes(h) ? s + (n.owner === 0 ? -20 : (n.city ? 2 : 1) * (6 - Math.abs(7 - (v.board.number[h] || 0))) * (v.players[n.owner]!.publicVp + 1)) : s), 0)

if (import.meta.main) {
  const [who = 'random', first = '0', games = '10'] = process.argv.slice(2)
  const e = load(), out = []
  for (let s = +first; s < +first + +games; s++) out.push(await playGame(e, seedOf(s), who === 'random' ? new Random(s) : who === 'greedy' ? new Greedy() : new GoodSettler()))
  mkdirSync(`${root}study/games/${who}`, { recursive: true })
  writeFileSync(`${root}study/games/${who}/batch-${first}.json`, JSON.stringify(out))
  console.log(who, first, `${out.filter((g) => g.won).length} of ${out.length} won, ${(out.reduce((a, g) => a + g.vp[0]!, 0) / out.length).toFixed(2)} points`)
}
