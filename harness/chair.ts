// Plays the open seat with any player against three Good Settlers and returns the record.
import type { Engine } from '../lib/engine.ts'
import { tell, view, winner, type View } from '../lib/view.ts'
/** `news` is what everybody at the table saw since the chair's last decision, oldest first. */
export interface Decision { v: View; legal: number[]; can: (moves: number[]) => boolean; engine: Engine; news: string[] }
/** Returns one or more moves to make now, and optionally a sentence on why. */
export interface Player { decide(d: Decision): Promise<{ moves: number[]; why?: string }>; /** Called when there is only one legal move. */ forced?(e: Engine): void }
export interface Played { seed: string; actions: number[]; won: boolean; vp: number[]; turns: number; why: Record<number, string> }

const NAMES = ['You', 'Blue', 'White', 'Plum']

export async function playGame(e: Engine, seed: string, p: Player, cap = 20000): Promise<Played> {
  const actions: number[] = [], why: Record<number, string> = {}
  e.reset(seed)
  let now = view(e), news: string[] = []
  const step = (a: number) => { e.step(a); actions.push(a); const next = view(e), line = tell(now, a, next, NAMES); if (line) news.push(line); now = next }
  while (!e.done() && actions.length < cap) {
    if (e.actor() !== 0) { step(e.think(true)); continue }
    const legal = e.legalActions()
    if (legal.length === 1) { p.forced?.(e); step(legal[0]!); continue }
    const can = (moves: number[]) => { e.copy(0, 2); for (const a of moves) { if (!e.legal(a, 2)) return false; e.step(a, 2) } return moves.length > 0 }
    const seen = news
    news = []
    const d = await p.decide({ v: now, legal, can, engine: e, news: seen })
    if (!can(d.moves)) throw new Error(`the player answered with moves that are not legal: ${d.moves}`)
    if (d.why) why[actions.length] = d.why
    d.moves.forEach(step)
  }
  const v = view(e)
  return { seed, actions, won: winner(v) === 0, vp: v.players.map((x) => x.vp), turns: v.turn + 1, why }
}
