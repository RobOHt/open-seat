import type { Engine } from './engine.ts'
import { EDGE_NODES, NODE_HEXES, PORT_NODES } from './topology.ts'

export const RES = ['brick', 'lumber', 'wool', 'grain', 'ore'] as const
export const DEV = ['knight', 'victory point', 'road building', 'year of plenty', 'monopoly'] as const
export const NOBODY = 255
export const FLAG = { none: 0, discard: 1, robber: 2, steal: 3, freeRoad: 6, trade: 7 } as const
export const A = {
  settle: 0, city: 54, road: 108, roll: 180, end: 181, discard: 182, robber: 187, steal: 206, bank: 210, buy: 235, knight: 236,
  roadBuilding: 237, plenty: 238, monopoly: 263, give: 268, want: 273, open: 278, accept: 279, decline: 280, confirm: 281, cancel: 285,
} as const

export interface Player {
  publicVp: number; vp: number; cards: number; devs: number; knights: number; road: number
  resources: number[]; dev: number[]; fresh: number[]; ports: boolean[]
  settlementsLeft: number; citiesLeft: number; roadsLeft: number; toDiscard: number
}
export interface View {
  setup: boolean; over: boolean; flag: number; turn: number; dice: number; actor: number; current: number; start: number; robber: number
  nodes: { owner: number; city: boolean }[]; edges: number[]
  players: Player[]; longest: number; army: number; bank: number[]; deck: number
  offer: { from: number; give: number[]; want: number[]; answers: ('waiting' | 'yes' | 'no' | 'self')[] } | null
  draft: { give: number[]; want: number[] }
  freeRoads: number; devPlayed: boolean
  board: { resource: number[]; number: number[]; port: number[] }
}

export function view(e: Engine, slot = 0): View {
  const g = (f: Parameters<Engine['get']>[0], n: number) => e.get(f, n, slot)
  const o = (f: Parameters<Engine['get']>[0]) => e.one(f, slot)
  const phase = o('phase'), flag = o('flag')
  const four = (f: Parameters<Engine['get']>[0]) => g(f, 4)
  const byPlayer = (f: Parameters<Engine['get']>[0]) => { const a = g(f, 20); return [0, 1, 2, 3].map((p) => a.slice(5 * p, 5 * p + 5)) }
  const res = byPlayer('player_resources'), dev = byPlayer('player_dev'), fresh = byPlayer('player_dev_bought_this_turn')
  const vp = four('player_vp'), pub = four('player_vp_without_dev'), hand = four('player_handsize'), devs = four('player_total_dev')
  const kn = four('player_knights_played'), rl = four('player_road_length'), ports = four('player_ports')
  const sl = four('player_settlement_count'), cl = four('player_city_count'), rd = four('player_road_count'), dr = four('player_discard_remaining')
  const resp = o('trade_response'), from = o('trade_proposer')
  const give = g('trade_give', 5), want = g('trade_want', 5)
  return {
    setup: phase < 2, over: phase === 3, flag, turn: e.turn(slot), dice: o('dice_roll'), actor: e.actor(slot), current: o('current_player'),
    start: o('start_player'), robber: o('robber_hex'),
    nodes: g('node', 54).map((b) => ({ owner: b & 3 ? (b >> 2) & 3 : -1, city: (b & 3) === 2 })),
    edges: g('edge', 72).map((b) => (b === NOBODY ? -1 : b)),
    players: [0, 1, 2, 3].map((p) => ({
      publicVp: pub[p]!, vp: vp[p]!, cards: hand[p]!, devs: devs[p]!, knights: kn[p]!, road: rl[p]!, resources: res[p]!, dev: dev[p]!, fresh: fresh[p]!,
      ports: [0, 1, 2, 3, 4, 5].map((b) => ((ports[p]! >> b) & 1) === 1), settlementsLeft: sl[p]!, citiesLeft: cl[p]!, roadsLeft: rd[p]!, toDiscard: dr[p]!,
    })),
    longest: o('longest_road_owner') === NOBODY ? -1 : o('longest_road_owner'), army: o('largest_army_owner') === NOBODY ? -1 : o('largest_army_owner'),
    bank: g('bank', 5), deck: g('dev_deck', 5).reduce((a, b) => a + b, 0),
    offer: flag === FLAG.trade ? { from, give, want, answers: [0, 1, 2, 3].map((p) => (['waiting', 'yes', 'no', 'self'] as const)[(resp >> (2 * p)) & 3]!) } : null,
    draft: { give, want }, freeRoads: o('free_roads_remaining'), devPlayed: o('dev_card_played') === 1, board: e.board(slot),
  }
}

export const winner = (v: View) => (v.over ? v.players.findIndex((p) => p.vp >= 10) : -1)
export const rate = (p: Player, r: number) => (p.ports[r] ? 2 : p.ports[5] ? 3 : 4)
export const bundle = (n: number[]) => n.flatMap((c, r) => (c ? [`${c} ${RES[r]}`] : [])).join(' and ') || 'nothing'
/** "6 ore, 9 grain" for the hexes around an intersection. */
export const spot = (v: View, n: number) =>
  NODE_HEXES[n]!.map((h) => (v.board.resource[h] === 5 ? 'desert' : `${v.board.number[h]} ${RES[v.board.resource[h]!]}`)).join(', ')
export const portAt = (v: View, n: number) => { const p = PORT_NODES.findIndex((ns) => ns.includes(n)); return p < 0 ? -1 : v.board.port[p]! }

/** One line about a move, from the state before and after it. Says only what everybody at the table can see. */
export function tell(b: View, a: number, n: View, names: string[]): string | null {
  const who = names[b.actor]!, you = who === 'You'
  const did = (past: string) => `${who} ${past}`
  if (a < 54) return did(`${b.setup ? 'placed' : 'built'} a settlement at ${spot(b, a)}.`)
  if (a < 108) return did(`built a city at ${spot(b, a - 54)}.`)
  if (a < 180) return did(b.setup ? 'placed a road.' : 'built a road.')
  if (a === A.roll) {
    if (n.dice === 7) return did('rolled 7.')
    const got = n.players.flatMap((p, i) => { const d = p.resources.map((c, r) => c - b.players[i]!.resources[r]!); return d.some((x) => x > 0) ? [`${names[i]} got ${bundle(d)}`] : [] })
    return did(`rolled ${n.dice}. ${got.length ? got.join(', ') + '.' : 'Nobody got anything.'}`)
  }
  if (a === A.end) return null
  if (a < A.robber) return did(`discarded 1 ${RES[a - A.discard]}.`)
  if (a < A.bank) {
    const stole = n.players[b.actor]!.cards - b.players[b.actor]!.cards === 1 ? n.players.findIndex((p, i) => i !== b.actor && p.cards < b.players[i]!.cards) : -1
    const from = stole < 0 ? '' : ` stole a card from ${names[stole] === 'You' ? 'you' : names[stole]}`
    if (a >= A.steal) return did(from.trim() + '.')
    const h = a - A.robber
    const place = b.board.resource[h] === 5 ? 'the desert' : `the ${b.board.number[h]} ${RES[b.board.resource[h]!]}`
    return did(`moved the robber to ${place}${from ? ` and${from}` : ''}.`)
  }
  if (a < A.buy) { const g = Math.floor((a - A.bank) / 5), w = (a - A.bank) % 5; return did(`traded ${b.players[b.actor]!.resources[g]! - n.players[b.actor]!.resources[g]!} ${RES[g]} for 1 ${RES[w]} with the bank.`) }
  if (a === A.buy) return did('bought a development card.')
  if (a === A.knight) return did('played a knight.')
  if (a === A.roadBuilding) return did('played road building.')
  if (a < A.monopoly) return did(`played year of plenty and took ${RES[Math.floor((a - A.plenty) / 5)]} and ${RES[(a - A.plenty) % 5]}.`)
  if (a < A.give) { const r = a - A.monopoly; return did(`played monopoly and took ${n.players[b.actor]!.resources[r]! - b.players[b.actor]!.resources[r]!} ${RES[r]}.`) }
  if (a < A.open) return null
  if (a === A.open) return did(`offered ${bundle(b.draft.give)} for ${bundle(b.draft.want)}.`)
  if (a === A.accept) return did('would take it.')
  if (a === A.decline) return n.offer || b.offer!.answers.includes('yes') ? null : 'Nobody took the offer.'
  if (a < A.cancel) return `${who} traded with ${names[a - A.confirm] === 'You' ? 'you' : names[a - A.confirm]}, ${bundle(b.offer!.give)} for ${bundle(b.offer!.want)}.`
  return b.offer ? did(`took ${you ? 'your' : 'the'} offer back.`) : null
}

const tile = (v: View, h: number) => (v.board.resource[h] === 5 ? 'the desert' : `the ${v.board.number[h]} ${RES[v.board.resource[h]!]}`)
/** An edge by the one or two hexes it borders. */
export function way(v: View, e: number): string {
  const [a, b] = EDGE_NODES[e]!, hexes = NODE_HEXES[a]!.filter((h) => NODE_HEXES[b]!.includes(h))
  return hexes.length > 1 ? `road between ${tile(v, hexes[0]!)} and ${tile(v, hexes[1]!)}` : `road on the coast of ${tile(v, hexes[0]!)}`
}

/** A short name for a move, for lists of candidates. */
export function short(v: View, a: number): string {
  if (a < 54) return `settlement at ${spot(v, a)}`
  if (a < 108) return `city at ${spot(v, a - 54)}`
  if (a < 180) return way(v, a - A.road)
  if (a === A.roll) return 'roll the dice'
  if (a === A.end) return 'end the turn'
  if (a < A.robber) return `discard ${RES[a - A.discard]}`
  if (a < A.steal) { const h = a - A.robber; return `robber to ${v.board.resource[h] === 5 ? 'the desert' : `the ${v.board.number[h]} ${RES[v.board.resource[h]!]}`}` }
  if (a < A.bank) return 'steal from another player'
  if (a < A.buy) return `swap ${RES[Math.floor((a - A.bank) / 5)]} for ${RES[(a - A.bank) % 5]} at the bank`
  if (a === A.buy) return 'buy a development card'
  if (a === A.knight) return 'play a knight'
  if (a === A.roadBuilding) return 'play road building'
  if (a < A.monopoly) return `year of plenty, ${RES[Math.floor((a - A.plenty) / 5)]} and ${RES[(a - A.plenty) % 5]}`
  if (a < A.give) return `monopoly on ${RES[a - A.monopoly]}`
  if (a < A.want) return `offer ${RES[a - A.give]} for something`
  if (a < A.open) return `ask the table for ${RES[a - A.want]}`
  return a === A.open ? 'make this offer' : a === A.accept ? 'accept the offer' : a === A.decline ? 'decline the offer' : a < A.cancel ? 'trade with a player who said yes' : 'take the offer back'
}
