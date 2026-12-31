// What a language model reads at each decision, and how its answer becomes engine moves.
import { EDGE_NODES, NODE_EDGES, NODE_HEXES } from '../lib/topology.ts'
import { A, bundle, DEV, FLAG, portAt, rate, RES, spot, type View } from '../lib/view.ts'

const TEXT = `You are playing a four-player game of the classic hex settlement board game (base rules, first to 10 points wins). You are Red. Blue, White and Plum are strong opponents.

Costs: road = brick + lumber. Settlement = brick + lumber + wool + grain (1 point). City = 2 grain + 3 ore, replaces a settlement (2 points, double production). Development card = wool + grain + ore.
Longest road (5 or more in a row) and largest army (3 or more knights) are worth 2 points each. Victory point cards count at once.
A settlement needs one of your roads and must be at least two edges from any other building. On a 7, players with more than 7 cards discard half, and the roller moves the robber, which blocks that hex. One development card per turn, not on the turn you buy it.
Pips say how often a number is rolled: 6 and 8 have 5, 5 and 9 have 4, 4 and 10 have 3, 3 and 11 have 2, 2 and 12 have 1.

At each decision you get the position and a list of moves. Answer with one JSON object and nothing else:
{"move": <MOVE>, "why": "<one short sentence>", "plan": "<what you are working towards, at most 25 words>"}
Your plan is shown to you again next time. Keep taking moves until you choose to end your turn.
When the list says you may offer a trade, you can answer with {"offer": {"give": {"wool": 1}, "want": {"ore": 1}}, "why": "...", "plan": "..."} in place of a move.
When you must discard, answer with {"discard": {"wool": 2, "brick": 1}, "why": "...", "plan": "..."}.`

/** How moves are named. 'numbers' is the first version of this harness, kept to measure the difference. */
export type Style = 'names' | 'numbers'
export const rules = (style: Style) => TEXT.replace('a list of moves', style === 'numbers' ? 'a numbered list of moves' : 'a list of moves, each with its name').replace('<MOVE>', style === 'numbers' ? '<number>' : '"<name of the move>"')

/** The name of a move, built from the same spot numbers the position uses. */
export function key(v: View, a: number): string {
  if (a < 54) return `settle-${a}`
  if (a < 108) return `city-${a - 54}`
  if (a < 180) return `road-${EDGE_NODES[a - A.road]!.join('-')}`
  if (a >= A.robber && a < A.steal) return `robber-${v.board.number[a - A.robber] || 'desert'}-${v.board.resource[a - A.robber] === 5 ? 'none' : RES[v.board.resource[a - A.robber]!]}-hex${a - A.robber}`
  if (a >= A.steal && a < A.bank) return `steal-${['blue', 'white', 'plum'][a - A.steal]}`
  if (a >= A.bank && a < A.buy) return `bank-${RES[Math.floor((a - A.bank) / 5)]}-for-${RES[(a - A.bank) % 5]}`
  if (a >= A.plenty && a < A.monopoly) return `plenty-${RES[Math.floor((a - A.plenty) / 5)]}-${RES[(a - A.plenty) % 5]}`
  if (a >= A.monopoly && a < A.give) return `monopoly-${RES[a - A.monopoly]}`
  if (a >= A.confirm && a < A.cancel) return `trade-with-${['red', 'blue', 'white', 'plum'][a - A.confirm]}`
  return ({ [A.roll]: 'roll', [A.end]: 'end-turn', [A.buy]: 'buy-card', [A.knight]: 'knight', [A.roadBuilding]: 'road-building', [A.accept]: 'accept', [A.decline]: 'decline', [A.cancel]: 'take-back' } as Record<number, string>)[a] ?? `move-${a}`
}

const COLOR = ['Red (you)', 'Blue', 'White', 'Plum']
const PIP = (n: number) => (n ? 6 - Math.abs(7 - n) : 0)
export const pips = (v: View, n: number) => NODE_HEXES[n]!.reduce((s, h) => s + PIP(v.board.number[h]!), 0)
const harbour = (v: View, n: number) => { const p = portAt(v, n); return p < 0 ? '' : p === 5 ? ', harbour 3:1' : `, harbour 2:1 ${RES[p]}` }
const place = (v: View, n: number) => `spot ${n} (${spot(v, n)}; ${pips(v, n)} pips${harbour(v, n)})`
const open = (v: View, n: number) => v.nodes[n]!.owner < 0 && NODE_EDGES[n]!.every((e) => v.nodes[EDGE_NODES[e]!.find((x) => x !== n)!]!.owner < 0)

/** Roads still needed from the player's network to each open spot. */
export function reach(v: View, me: number): Map<number, number> {
  const d = new Map<number, number>(), queue: number[] = []
  const add = (n: number, x: number) => { if (!d.has(n)) { d.set(n, x); queue.push(n) } }
  v.edges.forEach((o, e) => { if (o === me) EDGE_NODES[e]!.forEach((n) => add(n, 0)) })
  v.nodes.forEach((n, i) => { if (n.owner === me) add(i, 0) })
  while (queue.length) {
    const n = queue.shift()!
    if (v.nodes[n]!.owner >= 0 && v.nodes[n]!.owner !== me) continue
    for (const e of NODE_EDGES[n]!) if (v.edges[e]! < 0) add(EDGE_NODES[e]!.find((x) => x !== n)!, d.get(n)! + 1)
  }
  return d
}

/** An opponent's harbours, and the open spots it can reach with at most one more road. */
function ends(v: View, p: number): string {
  const ports = v.players[p]!.ports.flatMap((has, r) => (has ? [r === 5 ? '3:1' : `2:1 ${RES[r]}`] : []))
  const near = v.setup ? [] : [...reach(v, p)].filter(([n, d]) => d <= 1 && open(v, n)).sort((a, b) => a[1] - b[1] || pips(v, b[0]) - pips(v, a[0])).slice(0, 4).map(([n, d]) => `spot ${n} (${d ? '1 road away' : 'reached'})`)
  return `${ports.length ? ` Harbours: ${ports.join(', ')}.` : ''}${near.length ? ` Can expand to ${near.join(', ')}.` : ''}`
}

export function position(v: View, news: string[] = []): string {
  const me = v.players[0]!, far = reach(v, 0), out: string[] = []
  if (news.length) out.push(`Since your last decision: ${(news.length > 24 ? ['(earlier events left out)', ...news.slice(-24)] : news).join(' ')}\n`)
  out.push(v.setup ? 'Opening placement.' : `Turn ${v.turn + 1}. ${v.dice ? `Dice: ${v.dice}.` : 'Dice not rolled yet.'}`)
  if (!v.setup) out.push(`Your hand: ${bundle(me.resources)} (${me.cards} cards).${me.devs ? ` Development cards: ${me.dev.map((c, d) => c + me.fresh[d]! ? `${c + me.fresh[d]!} ${DEV[d]}${me.fresh[d] ? ' (new)' : ''}` : '').filter(Boolean).join(', ')}.` : ''} Bank rates: ${RES.map((r, i) => `${r} ${rate(me, i)}:1`).join(', ')}.`)
  v.players.forEach((p, i) => {
    const made = v.nodes.flatMap((n, k) => (n.owner === i ? [`${n.city ? 'city' : 'settlement'} at ${spot(v, k)}`] : []))
    out.push(`${COLOR[i]}: ${i ? p.publicVp : p.vp} points, ${p.cards} cards, ${p.devs} development cards, ${p.knights} knights played, road length ${p.road}${v.longest === i ? ' (longest road)' : ''}${v.army === i ? ' (largest army)' : ''}. ${made.join('; ') || 'Nothing built yet'}.${i ? ends(v, i) : ''}`)
  })
  const robber = v.board.resource[v.robber] === 5 ? 'the desert' : `${v.board.number[v.robber]} ${RES[v.board.resource[v.robber]!]}`
  out.push(`Robber on ${robber}. Bank: ${v.bank.map((c, r) => `${c} ${RES[r]}`).join(', ')}. ${v.deck} development cards left.`)
  if (!v.setup) {
    const goals = [...far].filter(([n]) => open(v, n)).sort((a, b) => a[1] - b[1] || pips(v, b[0]) - pips(v, a[0])).slice(0, 6)
    out.push(goals.length ? `Open spots near you: ${goals.map(([n, d]) => `${place(v, n)}, ${d === 0 ? 'reached' : `${d} more road${d > 1 ? 's' : ''}`}`).join('; ')}.` : 'There is no open spot you can still reach.')
  }
  return out.join('\n')
}

export function option(v: View, a: number): string {
  const who = (p: number) => COLOR[p]!
  if (a < 54) return `${v.setup ? 'Place' : 'Build'} a settlement on ${place(v, a)}`
  if (a < 108) return `Upgrade to a city at ${spot(v, a - 54)} (${pips(v, a - 54)} pips)`
  if (a < 180) {
    const [x, y] = EDGE_NODES[a - A.road]!, from = reach(v, 0)
    const to = (from.get(x) ?? 9) <= (from.get(y) ?? 9) ? y : x
    const on = open(v, to) ? place(v, to) : `spot ${to} (no settlement possible there)`
    const next = NODE_EDGES[to]!.filter((e) => v.edges[e]! < 0 && e !== a - A.road).map((e) => EDGE_NODES[e]!.find((n) => n !== to)!).filter((n) => open(v, n)).map((n) => place(v, n))
    return `${v.setup || v.flag === FLAG.freeRoad ? 'Place' : 'Build'} a road to ${on}${next.length ? `, one road from ${next.join(' and ')}` : ''}`
  }
  if (a === A.roll) return 'Roll the dice'
  if (a === A.end) return 'End your turn'
  if (a >= A.robber && a < A.steal) {
    const h = a - A.robber, hit = [0, 1, 2, 3].flatMap((p) => { const c = v.nodes.reduce((s, n, i) => s + (n.owner === p && NODE_HEXES[i]!.includes(h) ? (n.city ? 2 : 1) : 0), 0); return c ? [`${who(p)} ${c}`] : [] })
    return `Move the robber to ${v.board.resource[h] === 5 ? 'the desert' : `${v.board.number[h]} ${RES[v.board.resource[h]!]}`} (production blocked: ${hit.join(', ') || 'nobody'})`
  }
  if (a >= A.steal && a < A.bank) return `Steal from ${who(a - A.steal + 1)} (${v.players[a - A.steal + 1]!.cards} cards)`
  if (a >= A.bank && a < A.buy) { const g = Math.floor((a - A.bank) / 5); return `Trade ${rate(v.players[0]!, g)} ${RES[g]} for 1 ${RES[(a - A.bank) % 5]} with the bank` }
  if (a === A.buy) return 'Buy a development card'
  if (a === A.knight) return 'Play a knight'
  if (a === A.roadBuilding) return 'Play road building (two free roads)'
  if (a >= A.plenty && a < A.monopoly) return `Play year of plenty: take ${RES[Math.floor((a - A.plenty) / 5)]} and ${RES[(a - A.plenty) % 5]}`
  if (a >= A.monopoly && a < A.give) return `Play monopoly on ${RES[a - A.monopoly]}`
  if (a === A.accept) return `Accept the offer from ${who(v.offer!.from)} (${v.players[v.offer!.from]!.publicVp} points): you get ${bundle(v.offer!.give)} and give ${bundle(v.offer!.want)}`
  if (a === A.decline) return `Decline the offer from ${who(v.offer!.from)}, who wants ${bundle(v.offer!.want)} for ${bundle(v.offer!.give)}`
  if (a >= A.confirm && a < A.cancel) return `Trade with ${who(a - A.confirm)} (${v.players[a - A.confirm]!.publicVp} points), who said yes: you give ${bundle(v.offer!.give)} and get ${bundle(v.offer!.want)}`
  return 'Take the offer back'
}

export interface Answer { move?: number | string; offer?: { give?: Record<string, number>; want?: Record<string, number> }; discard?: Record<string, number>; why?: string; plan?: string }
/** The last complete JSON object in a reply. */
export function read(text: string): Answer | null {
  for (let end = text.lastIndexOf('}'); end >= 0; end = text.lastIndexOf('}', end - 1))
    for (let at = text.lastIndexOf('{', end); at >= 0; at = at ? text.lastIndexOf('{', at - 1) : -1) {
      try { const a = JSON.parse(text.slice(at, end + 1)) as Answer; if (a && typeof a === 'object' && ('move' in a || 'offer' in a || 'discard' in a)) return a } catch { /* a longer piece may parse */ }
    }
  return null
}
const counts = (o: Record<string, number> | undefined): number[] | null => {
  const out = [0, 0, 0, 0, 0]
  for (const [k, n] of Object.entries(o ?? {})) { const r = RES.indexOf(k as never); if (r < 0 || !Number.isInteger(n) || n < 0 || n > 19) return null; out[r] = n }
  return out
}
const list = (n: number[], base: number) => n.flatMap((c, r) => Array<number>(c).fill(base + r))
export const offerMoves = (a: Answer): number[] | null => { const g = counts(a.offer?.give), w = counts(a.offer?.want); return g && w ? [...list(g, A.give), ...list(w, A.want), A.open] : null }
export const discardMoves = (a: Answer): number[] | null => { const d = counts(a.discard); return d ? list(d, A.discard) : null }
/** Moves shown in the list. Composing an offer card by card is left out, since a whole offer is one answer. */
export const listed = (legal: number[]) => {
  const l = legal.filter((a) => a < A.give || a > A.open)
  return l.filter((a) => !(a >= A.plenty && a < A.monopoly && Math.floor((a - A.plenty) / 5) > (a - A.plenty) % 5))
}
