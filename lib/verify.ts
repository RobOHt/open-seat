import { Engine } from './engine.ts'
import { view, winner } from './view.ts'

/** A whole game: everything else follows from the seed and the moves. The challenger always has seat 0. */
export interface Trace { seed: string; actions: number[] }
export interface Verdict { ok: boolean; why?: string; at?: number; won?: boolean; vp?: number[]; turns?: number; moves?: number; checked?: number }

export const MAX_MOVES = 20000

/** Plays the game again. Every move has to be legal, and seats 1 to 3 have to move exactly as Good Settler does. */
export function verify(e: Engine, t: Trace, slot = 1): Verdict {
  if (!/^[0-9a-f]{16}$/.test(t.seed) || !Array.isArray(t.actions) || t.actions.length > MAX_MOVES) return { ok: false, why: 'this is not a game record' }
  e.reset(t.seed, slot)
  let checked = 0
  for (let i = 0; i < t.actions.length; i++) {
    const a = t.actions[i]!
    if (e.done(slot)) return { ok: false, at: i, why: 'the record goes on after the game ended' }
    if (!Number.isInteger(a) || !e.legal(a, slot)) return { ok: false, at: i, why: `move ${i} is not legal` }
    if (e.actor(slot) !== 0) {
      checked++
      if (e.think(true, slot) !== a) return { ok: false, at: i, why: `move ${i} is not what Good Settler plays` }
    }
    e.step(a, slot)
  }
  if (!e.done(slot)) return { ok: false, why: 'the game is not finished' }
  const v = view(e, slot)
  return { ok: true, won: winner(v) === 0, vp: v.players.map((p) => p.vp), turns: v.turn + 1, moves: t.actions.length, checked }
}
