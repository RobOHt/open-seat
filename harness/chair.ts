// Plays the open seat with any player against three Good Settlers and returns the record.
import type { Engine } from '../lib/engine.ts'
import { view, winner, type View } from '../lib/view.ts'
export interface Decision { v: View; legal: number[]; can: (moves: number[]) => boolean; engine: Engine }
/** Returns one or more moves to make now, and optionally a sentence on why. */
export interface Player { decide(d: Decision): Promise<{ moves: number[]; why?: string }> }
export interface Played { seed: string; actions: number[]; won: boolean; vp: number[]; turns: number; why: Record<number, string> }

export async function playGame(e: Engine, seed: string, p: Player, cap = 20000): Promise<Played> {
  const actions: number[] = [], why: Record<number, string> = {}
  const step = (a: number) => { e.step(a); actions.push(a) }
  e.reset(seed)
  while (!e.done() && actions.length < cap) {
    if (e.actor() !== 0) { step(e.think(true)); continue }
    const legal = e.legalActions()
    if (legal.length === 1) { step(legal[0]!); continue }
    const can = (moves: number[]) => { e.copy(0, 2); for (const a of moves) { if (!e.legal(a, 2)) return false; e.step(a, 2) } return moves.length > 0 }
    const d = await p.decide({ v: view(e), legal, can, engine: e })
    if (!can(d.moves)) throw new Error(`the player answered with moves that are not legal: ${d.moves}`)
    if (d.why) why[actions.length] = d.why
    d.moves.forEach(step)
  }
  const v = view(e)
  return { seed, actions, won: winner(v) === 0, vp: v.players.map((x) => x.vp), turns: v.turn, why }
}
