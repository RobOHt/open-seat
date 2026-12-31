import { useEffect, useMemo, useRef, useState } from 'react'
import { chance } from '../../lib/chance.ts'
import type { Engine } from '../../lib/engine.ts'
import { open, type Saved } from '../../lib/record.ts'
import type { Trace } from '../../lib/verify.ts'
import { A, bundle, short, tell, view, winner, type View } from '../../lib/view.ts'
import { Board, SEATS } from './Board.tsx'
import { brain, loaded, type Moment } from './brain.ts'
import { Cards, Players } from './Play.tsx'
import type { Route } from './route.ts'
import { NAMES, plainEngine } from './useGame.ts'

type Source = Extract<Route, { page: 'game' }>
async function fetchTrace(r: Source): Promise<Trace & { why?: Record<string, string> }> {
  if (r.mine) {
    const g = JSON.parse(localStorage.getItem('open-seat-game') ?? 'null') as Trace | null
    if (!g?.actions.length) throw new Error('There is no game on this device yet.')
    return g
  }
  const res = await fetch(r.from ? `/data/${encodeURIComponent(r.from)}.json` : `/api/games/${encodeURIComponent(r.id ?? '')}`)
  if (!res.ok) throw new Error('This game is not here.')
  const b = (await res.json()) as Saved | Saved[]
  const g = Array.isArray(b) ? b[r.n ?? 0] : b
  if (!g) throw new Error('This game is not here.')
  return { ...open(g), why: g.why }
}

interface Film { trace: Trace; lines: ({ at: number; seat: number; text: string } | null)[]; turns: number[]; won: number; vp: number[]; why?: Record<string, string> }

export function Replay({ route, who }: { route: Source; who: string }) {
  const e = useRef<Engine | null>(null)
  const [film, setFilm] = useState<Film | null>(null)
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false)
  const [v, setV] = useState<View | null>(null)
  const [moments, setMoments] = useState<Moment[] | null>(null), [part, setPart] = useState<number | null>(null)
  const [trouble, setTrouble] = useState('')
  const names = useMemo(() => [who, ...NAMES.slice(1)], [who])

  useEffect(() => {
    let live = true
    setFilm(null); setMoments(null); setTrouble('')
    void (async () => {
      const [eng, trace] = await Promise.all([plainEngine(), fetchTrace(route)])
      if (!live) return
      e.current = eng; eng.reset(trace.seed)
      const lines: Film['lines'] = [], turns: number[] = []
      let w = view(eng)
      trace.actions.forEach((a, i) => { const seat = w.actor; turns.push(w.setup ? 0 : w.turn + 1); eng.step(a); const n = view(eng), t = tell(w, a, n, names); lines.push(t ? { at: i, seat, text: t } : null); w = n })
      setFilm({ trace, lines, turns, won: winner(w), vp: w.players.map((p) => p.vp), why: trace.why }); setAt(trace.why ? 0 : trace.actions.length)
    })().catch((err: Error) => live && setTrouble(err.message))
    return () => { live = false }
  }, [route.mine, route.id, route.from, route.n, names])

  useEffect(() => {
    if (!film || !e.current) return
    e.current.reset(film.trace.seed)
    for (let i = 0; i < at; i++) e.current.step(film.trace.actions[i]!)
    setV(view(e.current))
  }, [film, at])

  useEffect(() => {
    if (!playing || !film) return
    if (at >= film.trace.actions.length) { setPlaying(false); return }
    const id = setTimeout(() => setAt(at + 1), film.lines[at] ? 420 : 40)
    return () => clearTimeout(id)
  }, [playing, at, film])

  const score = async () => {
    if (!film) return
    setPart(0)
    try { await brain.load((p) => setPart(p * 0.5)); setMoments(await brain.review(film.trace.seed, film.trace.actions, (p) => setPart(0.5 + p * 0.5))) } catch (err) { setTrouble((err as Error).message) }
    setPart(null)
  }
  useEffect(() => { if (film && !moments && part === null && (route.mine || loaded === 1)) void score() }, [film])

  if (trouble && !film) return <section className="page"><h1>Nothing to show</h1><p>{trouble}</p></section>
  if (!film || !v) return <section className="sea"><div className="table"><div className="board waiting" /></div></section>
  const total = film.trace.actions.length
  const key = film.why && Object.keys(film.why).map(Number).filter((k) => k < at).sort((a, b) => b - a)[0]
  const reason = key === undefined ? null : { at: key, text: film.why![key]! }
  const seek = (n: number) => { setPlaying(false); setAt(Math.max(0, Math.min(total, n))) }
  const { decisions, agreed, odd } = compare(moments, film.trace.actions)
  return (
    <>
      <section className="sea">
        <div className="table">
          <div className="stage"><Board v={v} label="The board at this move" />
            <div className="tape">
              <button aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (at >= total) setAt(0); setPlaying(!playing) }}>{playing ? 'Pause' : 'Play'}</button>
              <button aria-label="One move back" onClick={() => seek(at - 1)}>−</button>
              <input type="range" aria-label="Move" min={0} max={total} value={at} onChange={(x) => seek(+x.target.value)} />
              <button aria-label="One move on" onClick={() => seek(at + 1)}>+</button>
              <span>{at === 0 ? 'Start' : film.turns[at - 1] ? `Turn ${film.turns[at - 1]}` : 'Placement'}</span>
            </div>
          </div>
          <div className="side">
            <Players v={v} faceUp />
            <p className="say">{at > 0 && (film.lines.slice(0, at).findLast(Boolean)?.text ?? '')}</p>
            {reason && <p className="why"><b>{who} on its {reason.at === at - 1 ? 'move' : 'last move'}:</b> {reason.text}</p>}
            <h2>{film.won === 0 ? `${who} won in ${film.turns.at(-1)} turns` : `${NAMES[film.won] ?? 'Nobody'} won, ${who === 'You' ? 'you' : who} had ${film.vp[0]} points`}</h2>
            {moments ? <>
              <Chart moments={moments} turns={film.turns} at={at} seek={seek} who={who} />
              <p>{who === 'You' ? 'You' : who} and Good Settler agreed on {agreed} of {decisions} choices, counting any two trade offers as the same. {odd.length ? 'They differed most here.' : ''}</p>
              <ol className="odd">{odd.map((m) => <Odd key={m.at} m={m} film={film} seek={seek} engine={e.current!} />)}</ol>
            </> : part === null ? <><p>Good Settler can score every position of this game from each chair.</p><button className="main" onClick={() => void score()}>Score this game</button>{loaded < 1 && <span className="note"> Loads the model, 18 MB.</span>}</>
              : <p className="load"><span style={{ width: `${part * 100}%` }} />{part < 0.5 && loaded < 1 ? 'Loading the model' : 'Scoring every move'}</p>}
          </div>
        </div>
      </section>
      <section className="page"><h2>Every hand is open here</h2><p>Good Settler never sees another hand while it plays. In a replay all cards are face up. These are the cards in the chair at this move.</p><Cards n={v.players[0]!.resources} /></section>
    </>
  )
}

const composing = (a: number) => a >= A.give && a <= A.open
/** The chair's real choices next to Good Settler's. An offer is put together card by card but counts as one choice. */
function compare(moments: Moment[] | null, actions: number[]) {
  const mine = (moments ?? []).filter((m) => m.seat === 0 && m.choices > 1 && !(m.played >= A.discard && m.played < A.robber) && !(composing(m.played) && composing(actions[m.at - 1] ?? 0)))
  const same = (m: Moment) => m.played === m.action || (composing(m.played) && composing(m.action))
  const odd = mine.filter((m) => !same(m)).map((m) => ({ ...m, gap: Math.log(m.top[0]!.p / Math.max(m.pPlayed, 1e-6)) })).sort((a, b) => b.gap - a.gap).slice(0, 6).sort((a, b) => a.at - b.at)
  return { decisions: mine.length, agreed: mine.filter(same).length, odd }
}

function Odd({ m, film, seek, engine }: { m: Moment; film: Film; seek: (n: number) => void; engine: Engine }) {
  const [mine, theirs] = useMemo(() => {
    engine.reset(film.trace.seed, 3)
    for (let i = 0; i < m.at; i++) engine.step(film.trace.actions[i]!, 3)
    const v = view(engine, 3)
    let played = short(v, m.played)
    if (composing(m.played)) {
      let i = m.at
      while (composing(film.trace.actions[i]!) && film.trace.actions[i] !== A.open) engine.step(film.trace.actions[i++]!, 3)
      const { give, want } = view(engine, 3).draft
      played = `offer ${bundle(give)} for ${bundle(want)}`
    }
    return [played, composing(m.action) ? 'offer a trade' : short(v, m.action)]
  }, [m, film, engine])
  return <li><button className="link" onClick={() => seek(m.at)}>{film.turns[m.at] ? `Turn ${film.turns[m.at]}` : 'Placement'}</button><span>Played: {mine}. Good Settler: {theirs}{m.top[0]!.action === m.action ? `, ${Math.round(m.top[0]!.p * 100)}% sure` : ''}.</span></li>
}

function Chart({ moments, turns, at, seek, who }: { moments: Moment[]; turns: number[]; at: number; seek: (n: number) => void; who: string }) {
  const W = 420, H = 170, n = turns.length, x = (i: number) => 30 + (i / n) * (W - 34), y = (p: number) => 8 + (1 - p) * (H - 30)
  const path = (seat: number) => { let d = ''; moments.filter((m) => m.seat === seat).forEach((m) => { const X = x(m.at).toFixed(1), Y = y(chance(m.value)).toFixed(1); d += d ? `H${X}V${Y}` : `M${X} ${Y}` }); return d }
  const now = moments.findLast((m) => m.seat === 0 && m.at < Math.max(at, 1))
  return (
    <figure className="chart">
      <figcaption>What Good Settler thinks each seat's chance is, from that seat's own cards. {now && <b>{who}: {Math.round(chance(now.value) * 100)}%</b>}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chance of winning over the game" onClick={(ev) => { const b = ev.currentTarget.getBoundingClientRect(); seek(Math.round((((ev.clientX - b.left) / b.width) * W - 30) / (W - 34) * n)) }}>
        {[0, 0.25, 0.5, 0.75, 1].map((p) => <g key={p}><path d={`M30 ${y(p)}H${W}`} className={p === 0.25 ? 'even' : 'grid'} /><text x="25" y={y(p) + 4}>{p * 100}</text></g>)}
        {[3, 2, 1].map((s) => <path key={s} d={path(s)} fill="none" stroke={s === 2 ? '#9a927c' : SEATS[s]!.fill} strokeWidth="1.3" opacity=".55" />)}
        <path d={path(0)} fill="none" stroke={SEATS[0]!.fill} strokeWidth="2.6" />
        <path d={`M${x(at)} 4V${H - 18}`} className="cursor" /><text x="30" y={H - 4} className="start">start</text><text x={W} y={H - 4}>turn {turns.at(-1)}</text>
      </svg>
    </figure>
  )
}
