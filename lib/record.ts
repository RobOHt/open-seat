import type { Trace } from './verify.ts'
/** Two base-36 digits a move, so a game fits in about a kilobyte. */
export const pack = (actions: number[]) => actions.map((a) => a.toString(36).padStart(2, '0')).join('')
export const unpack = (s: string) => { if (s.length % 2 || !/^[0-9a-z]*$/.test(s)) throw new Error('not a game record'); return (s.match(/../g) ?? []).map((x) => parseInt(x, 36)) }
export interface Saved { seed: string; moves: string; won: boolean; vp: number[]; turns: number; /** A language model's reason for a move, by the number of the move. */ why?: Record<string, string> }
export const open = (g: { seed: string; moves: string }): Trace => ({ seed: g.seed, actions: unpack(g.moves) })
