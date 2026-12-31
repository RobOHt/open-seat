import { useCallback, useEffect, useRef, useState } from 'react'
import { Engine, seedOf } from '../../lib/engine.ts'
import { A, FLAG, tell, view, winner, type View } from '../../lib/view.ts'
import { SEATS } from './Board.tsx'
import { brain, type Thought } from './brain.ts'

export const NAMES = SEATS.map((s) => s.name)
export interface Line { n: number; seat: number; text: string }
export type Last = { kind: 'node' | 'edge' | 'hex'; i: number } | null
export interface Game {
  seed: string; token: string | null; actions: number[]; hints: number
  v: View; legal: Set<number>; lines: Line[]; last: Last; asked: Thought | null; turned: number
}
let module: Promise<WebAssembly.Module> | null = null
/** An engine without the model, for showing positions. */
export const plainEngine = async () => new Engine(await (module ??= WebAssembly.compileStreaming(fetch('/engine/seat-fixed.wasm')).catch((e) => { module = null; throw e })))

const KEY = 'open-seat-game'
const save = (g: { seed: string; token: string | null; actions: number[]; hints: number }) => { try { localStorage.setItem(KEY, JSON.stringify({ seed: g.seed, token: g.token, actions: g.actions, hints: g.hints })) } catch { /* private window */ } }
const quiet = (a: number) => (a >= A.give && a < A.open) || a === A.end || a === A.decline || (a >= A.discard && a < A.robber)
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function newSeed(): Promise<{ seed: string; token: string | null }> {
  try {
    const r = await fetch('/api/seed', { signal: AbortSignal.timeout(2500) })
    if (r.ok) return (await r.json()) as { seed: string; token: string }
  } catch { /* the game works without the server, it just can't go on the board */ }
  const b = crypto.getRandomValues(new Uint32Array(2))
  return { seed: seedOf(b[0]!).slice(8) + seedOf(b[1]!).slice(8), token: null }
}

export function useGame() {
  const [game, setGame] = useState<Game | null>(null)
  const [part, setPart] = useState(0)
  const [trouble, setTrouble] = useState<string | null>(null)
  const [fast, setFast] = useState(false)
  const eng = useRef<Engine | null>(null), chain = useRef<Promise<unknown>>(Promise.resolve()), run = useRef(0), pace = useRef(false)
  const cur = useRef<Game | null>(null)
  pace.current = fast

  const show = (g: Game) => { cur.current = g; setGame(g) }
  const fail = useCallback((e: unknown) => setTrouble(e instanceof Error ? e.message : String(e)), [])

  /** Puts a move on the board, tells the model about it, and remembers the game. */
  const apply = useCallback((a: number) => {
    const g = cur.current!, e = eng.current!
    if (!e.legal(a)) return false
    e.step(a)
    const v = view(e), text = tell(g.v, a, v, NAMES)
    const last: Last = a < 54 ? { kind: 'node', i: a } : a < 108 ? { kind: 'node', i: a - 54 } : a < 180 ? { kind: 'edge', i: a - 108 } : a >= A.robber && a < A.steal ? { kind: 'hex', i: a - A.robber } : null
    const lines = text ? [{ n: g.actions.length, seat: g.v.actor, text }, ...g.lines] : g.lines
    show({ ...g, actions: [...g.actions, a], v, legal: new Set(e.legalActions()), lines, last: last ?? (quiet(a) ? g.last : null), asked: null })
    const id = run.current
    chain.current = chain.current.then(() => (id === run.current ? brain.step(a) : null))
    chain.current.catch(fail)
    save(cur.current!)
    return true
  }, [fail])

  const begin = useCallback(async (fresh: boolean) => {
    const id = ++run.current
    setTrouble(null)
    try {
      eng.current ??= await plainEngine()
      const e = eng.current
      let start: { seed: string; token: string | null; actions: number[]; hints: number } | null = null
      if (!fresh) try { start = JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { /* unreadable */ }
      let begun = start ?? { ...(await newSeed()), actions: [], hints: 0 }
      if (id !== run.current) return
      const play = (actions: number[]) => {
        e.reset(begun.seed)
        let v = view(e), last: Last = null; const lines: Line[] = []
        actions.forEach((a, n) => { const seat = v.actor; e.step(a); const w = view(e), t = tell(v, a, w, NAMES); if (t) lines.unshift({ n, seat, text: t }); v = w; if (a < 180) last = null })
        return { v, lines, last }
      }
      let p: ReturnType<typeof play>
      try { p = play(begun.actions) } catch { begun = { ...begun, actions: [], hints: 0 }; p = play([]) }
      save({ ...begun })
      show({ ...begun, ...p, legal: new Set(e.legalActions()), asked: null, turned: id })
      const { actions, seed } = begun
      chain.current = brain.load(setPart).then(() => { if (id === run.current) { setPart(1); return brain.game(seed, actions) } })
      chain.current.catch(fail)
    } catch (err) { fail(err) }
  }, [fail])

  useEffect(() => { void begin(false); return () => { run.current++ } }, [begin])

  // Whoever is to act: a Good Settler moves, and on your turn it only thinks, so its memory of the game goes on.
  const n = game?.actions.length ?? -1, id = game?.turned ?? 0
  useEffect(() => {
    const g = cur.current
    if (!g || g.v.over || id !== run.current) return
    let live = true
    const mine = g.v.actor === 0
    const thought = chain.current.then(() => (id === run.current ? brain.think() : null))
    chain.current = thought
    const t0 = performance.now()
    thought.then(async (t) => {
      if (!t || !live || id !== run.current) return
      if (mine) {
        const forced = g.v.flag === FLAG.trade && g.v.offer!.from !== 0 && g.legal.size === 1
        if (forced) { await wait(pace.current ? 30 : 500); if (live && id === run.current) apply(A.decline) } else show({ ...cur.current!, asked: t })
        return
      }
      const pause = pace.current ? 40 : quiet(t.action) ? 90 : t.action === A.roll ? 700 : 950
      await wait(Math.max(0, pause - (performance.now() - t0)))
      if (live && id === run.current) apply(t.action)
    }).catch(fail)
    return () => { live = false }
  }, [n, id, apply, fail])

  const act = useCallback((a: number) => (cur.current?.v.actor === 0 ? apply(a) : false), [apply])
  /** Tries a list of moves on a copy first, so a trade is either made whole or not at all. */
  const can = useCallback((list: number[]) => {
    const e = eng.current
    if (!e || cur.current?.v.actor !== 0) return false
    e.copy(0, 2)
    for (const a of list) { if (!e.legal(a, 2)) return false; e.step(a, 2) }
    return true
  }, [])
  const hinted = useCallback(() => { const g = cur.current; if (g) { show({ ...g, hints: g.hints + 1 }); save(cur.current!) } }, [])
  return { game, part, trouble, fast, setFast, act, can, hinted, restart: () => begin(true), won: game ? winner(game.v) : -1 }
}
