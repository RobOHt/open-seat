import { useEffect, useMemo, useState } from 'react'
import { pack } from '../../lib/record.ts'
import { chance } from '../../lib/chance.ts'
import { A, bundle, DEV, FLAG, rate, RES, short, type View } from '../../lib/view.ts'
import { Board, MarkIcon, SEATS, TILE, type Pick } from './Board.tsx'
import { go } from './route.ts'
import { NAMES, useGame } from './useGame.ts'

const COST = { road: [1, 1, 0, 0, 0], settle: [1, 1, 1, 1, 0], city: [0, 0, 0, 2, 3], buy: [0, 0, 1, 1, 1] }
const none = () => [0, 0, 0, 0, 0]
type Mode = 'road' | 'settle' | 'city' | 'trade' | 'plenty' | 'monopoly' | null

export function Cards({ n, onPick, chosen }: { n: number[]; onPick?: (r: number) => void; chosen?: number[] }) {
  return (
    <div className="cards">
      {n.map((c, r) => {
        const inner = <><span className="face" style={{ background: TILE[r] }}><MarkIcon r={r} /></span><b>{c}</b><span className="kind">{RES[r]}</span>{chosen?.[r] ? <i>−{chosen[r]}</i> : null}</>
        return onPick ? <button key={r} className={c ? 'card' : 'card empty'} disabled={!c} onClick={() => onPick(r)}>{inner}</button> : <div key={r} className={c ? 'card' : 'card empty'}>{inner}</div>
      })}
    </div>
  )
}

export function Players({ v, faceUp }: { v: View; faceUp?: boolean }) {
  return (
    <ul className={faceUp ? 'players face-up' : 'players'}>
      {v.players.map((p, i) => (
        <li key={i} className={v.actor === i && !v.over ? 'now' : ''}>
          <span className="who"><i style={{ background: SEATS[i]!.fill, borderColor: SEATS[i]!.edge }} />{faceUp && i === 0 ? 'The chair' : NAMES[i]}</span>
          <span className="vp"><b>{faceUp || v.over || i === 0 ? p.vp : p.publicVp}</b> {p.publicVp === 1 ? 'point' : 'points'}</span>
          <span className="rest">{p.cards} {p.cards === 1 ? 'card' : 'cards'}, {p.devs} dev{p.knights ? `, ${p.knights} ${p.knights === 1 ? 'knight' : 'knights'}` : ''}{v.longest === i ? <em>longest road</em> : null}{v.army === i ? <em>largest army</em> : null}</span>
          {faceUp && <span className="open">{p.resources.map((c, r) => c > 0 && <span key={r}><MarkIcon r={r} size={17} />{c}</span>)}</span>}
        </li>
      ))}
    </ul>
  )
}

const Cost = ({ of }: { of: number[] }) => <span className="cost">{of.flatMap((c, r) => Array.from({ length: c }, (_, i) => <i key={`${r}${i}`} style={{ background: TILE[r] }} title={RES[r]} />))}</span>

let keys = false
addEventListener('keydown', () => { keys = true }, true)
addEventListener('pointerdown', () => { keys = false }, true)

export function Play() {
  const g = useGame()
  const [mode, setMode] = useState<Mode>(null)
  const [give, setGive] = useState(none), [want, setWant] = useState(none), [drop, setDrop] = useState(none)
  const [hint, setHint] = useState(false)
  const moves = g.game?.actions.length ?? 0
  useEffect(() => { setMode(null); setHint(false); setDrop(none()) }, [moves])
  useEffect(() => { setGive(none()); setWant(none()) }, [g.game?.v.turn, g.game?.v.dice, g.game?.v.players[0]!.cards])

  // After a move with the keyboard, the next choice gets the focus.
  useEffect(() => { if (document.activeElement === document.body && keys) document.querySelector<HTMLElement>('.stage .spot, .side .moves .main:enabled')?.focus({ preventScroll: true }) }, [moves, g.game?.v.actor, mode])

  const v = g.game?.v, legal = g.game?.legal
  const mine = !!v && v.actor === 0 && !v.over
  const range = (from: number, n: number) => (legal && mine ? Array.from({ length: n }, (_, i) => i).filter((i) => legal.has(from + i)) : [])
  const free = mine && v.flag === FLAG.none && !v.setup
  const spots = useMemo<Pick | undefined>(() => {
    if (!v || !mine) return undefined
    const nodes = range(A.settle, 54), cities = range(A.city, 54), edges = range(A.road, 72), hexes = range(A.robber, 19)
    const on: Pick['on'] = (kind, i) => g.act(kind === 'hex' ? A.robber + i : kind === 'edge' ? A.road + i : mode === 'city' ? A.city + i : i)
    if (v.setup || v.flag === FLAG.freeRoad) return { nodes, edges, on }
    if (hexes.length) return { hexes, on }
    if (mode === 'settle') return { nodes, on }
    if (mode === 'city') return { nodes: cities, city: true, on }
    if (mode === 'road') return { edges, on }
    return undefined
  }, [v, mine, mode, legal])

  if (!v || !g.game) return <section className="sea"><div className="table"><div className="board waiting">{g.trouble ? <p>{g.trouble}</p> : null}</div></div></section>
  const me = v.players[0]!, over = v.over
  const thinking = !over && !mine
  const offered = [...give.flatMap((c, r) => Array<number>(c).fill(A.give + r)), ...want.flatMap((c, r) => Array<number>(c).fill(A.want + r)), A.open]
  const kinds = give.filter(Boolean).length, wanted = want.reduce((a, b) => a + b, 0), gr = give.findIndex(Boolean), wr = want.findIndex(Boolean)
  const bank = kinds === 1 && wanted === 1 && give[gr] === rate(me, gr) ? A.bank + gr * 5 + wr : -1
  const dropped = drop.reduce((a, b) => a + b, 0)
  const playable = (a: number) => mine && legal!.has(a)
  const plenty = range(A.plenty, 25)

  const say = over ? (g.won === 0 ? 'You won.' : `${NAMES[g.won] ?? 'Nobody'} won with ${v.players[g.won]?.vp ?? 0} points.`)
    : thinking ? (g.part < 1 ? `Good Settler is on its way, ${Math.round(g.part * 18.2)} of 18 MB.` : `${NAMES[v.actor]} is ${v.flag === FLAG.trade && v.offer?.from === 0 ? 'looking at your offer' : v.flag === FLAG.discard ? 'discarding' : 'thinking'}.`)
    : v.setup ? (range(0, 54).length ? 'Place a settlement. Tap one of the yellow dots.' : 'Now a road next to it.')
    : v.flag === FLAG.discard ? `A 7. You have ${me.cards} cards, so discard ${me.toDiscard}.`
    : v.flag === FLAG.robber ? 'Move the robber. Tap a hex.'
    : v.flag === FLAG.steal ? 'Whom do you steal from?'
    : v.flag === FLAG.freeRoad ? `Place ${v.freeRoads === 1 ? 'one more free road' : 'two free roads'}.`
    : v.flag === FLAG.trade ? (v.offer!.from === 0 ? 'Someone said yes. Pick a partner.' : `${NAMES[v.offer!.from]} offers you a trade${legal!.size === 1 ? ', but you lack the cards' : ''}.`)
    : v.dice === 0 ? 'Your turn. Roll the dice.' : mode === 'road' || mode === 'settle' || mode === 'city' ? 'Tap a yellow spot on the board.' : `You rolled ${v.dice}. Build, trade, or end your turn.`

  return (
    <section className="sea">
      <div className="table">
        <div className="stage">
          <Board v={v} pick={spots} last={g.game.last} />
        </div>
        <div className="side">
          <Players v={v} />
          <p className="say" role="status">{say}</p>
          {g.trouble && <p className="trouble">Something went wrong: {g.trouble}. <button className="link" onClick={() => location.reload()}>Load the page again</button> and the game goes on where it was.</p>}

          {!over && <Cards n={me.resources} chosen={drop} onPick={mine && v.flag === FLAG.discard ? (r) => { if (dropped < me.toDiscard && drop[r]! < me.resources[r]!) setDrop(drop.map((c, i) => c + (i === r ? 1 : 0))) } : undefined} />}

          <div className="moves">
            {mine && v.flag === FLAG.discard && <>
              <button className="main" disabled={dropped !== me.toDiscard} onClick={() => drop.forEach((c, r) => { for (let i = 0; i < c; i++) g.act(A.discard + r) })}>Discard {dropped} of {me.toDiscard}</button>
              <button disabled={!dropped} onClick={() => setDrop(none())}>Start over</button></>}
            {mine && v.flag === FLAG.steal && range(A.steal, 3).map((i) => <button key={i} className="main" onClick={() => g.act(A.steal + i)}>{NAMES[i + 1]}, {v.players[i + 1]!.cards} cards</button>)}
            {mine && v.offer && v.offer.from !== 0 && <>
              <p className="deal">You get <b>{bundle(v.offer.give)}</b> and give <b>{bundle(v.offer.want)}</b>.</p>
              <button className="main" disabled={!playable(A.accept)} onClick={() => g.act(A.accept)}>Take it</button><button onClick={() => g.act(A.decline)}>No thanks</button></>}
            {mine && v.offer && v.offer.from === 0 && <>
              {[1, 2, 3].filter((p) => playable(A.confirm + p)).map((p) => <button key={p} className="main" onClick={() => g.act(A.confirm + p)}>Trade with {NAMES[p]}</button>)}
              <button onClick={() => g.act(A.cancel)}>Never mind</button></>}

            {free && v.dice === 0 && <button className="main" onClick={() => g.act(A.roll)}>Roll the dice</button>}
            {free && v.dice > 0 && <>
              <button className={mode === 'road' ? 'on' : ''} disabled={!range(A.road, 72).length} onClick={() => setMode(mode === 'road' ? null : 'road')}>Road<Cost of={COST.road} /></button>
              <button className={mode === 'settle' ? 'on' : ''} disabled={!range(A.settle, 54).length} onClick={() => setMode(mode === 'settle' ? null : 'settle')}>Settlement<Cost of={COST.settle} /></button>
              <button className={mode === 'city' ? 'on' : ''} disabled={!range(A.city, 54).length} onClick={() => setMode(mode === 'city' ? null : 'city')}>City<Cost of={COST.city} /></button>
              <button disabled={!playable(A.buy)} onClick={() => g.act(A.buy)}>Dev card<Cost of={COST.buy} /></button>
              <button className={mode === 'trade' ? 'on' : ''} disabled={!me.cards} onClick={() => setMode(mode === 'trade' ? null : 'trade')}>Trade</button>
              <button className="main" onClick={() => g.act(A.end)}>End turn</button></>}
          </div>

          {free && mode === 'trade' && <div className="panel">
            {([['You give', give, setGive], ['You get', want, setWant]] as const).map(([title, n, set], side) => (
              <div key={title} className="row"><span>{title}</span>{RES.map((name, r) => {
                const max = side ? 6 : me.resources[r]!
                return <span key={r} className="step"><button aria-label={`${title}, one ${name} less`} disabled={!n[r]} onClick={() => set(n.map((c, i) => c - (i === r ? 1 : 0)))}>−</button>
                  <span className="face" style={{ background: TILE[r] }}><MarkIcon r={r} size={18} /></span><b>{n[r]}</b>
                  <button aria-label={`${title}, one ${name} more`} disabled={n[r]! >= max || (side ? give : want)[r]! > 0} onClick={() => set(n.map((c, i) => c + (i === r ? 1 : 0)))}>+</button></span>
              })}</div>))}
            <div className="moves"><button className="main" disabled={!g.can(offered)} onClick={() => offered.forEach((a) => g.act(a))}>Offer it to the table</button>
              <button disabled={bank < 0 || !playable(bank)} onClick={() => g.act(bank)}>Trade with the bank</button></div>
            <p className="note">Your bank rates: {RES.map((name, r) => `${name} ${rate(me, r)}:1`).join(', ')}.</p>
          </div>}

          {!over && !v.setup && (me.devs > 0) && <div className="devs">{me.dev.map((c, d) => c + me.fresh[d]! > 0 && <span key={d} className="dev">
            {d === 1 ? <>{c} victory point{c > 1 ? 's' : ''}, already counted</> : <>
              <button disabled={d === 0 ? !playable(A.knight) : d === 2 ? !playable(A.roadBuilding) : d === 3 ? !plenty.length : !range(A.monopoly, 5).length}
                onClick={() => (d === 0 ? g.act(A.knight) : d === 2 ? g.act(A.roadBuilding) : setMode(d === 3 ? 'plenty' : 'monopoly'))}>Play {DEV[d]}</button>
              {c + me.fresh[d]! > 1 ? ` ×${c + me.fresh[d]!}` : ''}{!c && me.fresh[d] ? ' next turn' : ''}</>}
          </span>)}</div>}
          {mine && mode === 'plenty' && <div className="panel"><p>Take two cards from the bank.</p><div className="pairs">{plenty.filter((i) => Math.floor(i / 5) <= i % 5).map((i) => <button key={i} onClick={() => g.act(A.plenty + i)}><MarkIcon r={Math.floor(i / 5)} size={20} /><MarkIcon r={i % 5} size={20} /><span className="off">{RES[Math.floor(i / 5)]} and {RES[i % 5]}</span></button>)}</div></div>}
          {mine && mode === 'monopoly' && <div className="panel"><p>Take every card of one kind from the others.</p><div className="pairs">{range(A.monopoly, 5).map((r) => <button key={r} onClick={() => g.act(A.monopoly + r)}><MarkIcon r={r} size={20} />{RES[r]}</button>)}</div></div>}

          {over && <End g={g} />}
          {mine && legal!.size > 1 && (hint && g.game.asked ? <div className="hint"><p>In your chair Good Settler would <b>{verb(short(v, g.game.asked.action))}</b>. It gives you {percent(chance(g.game.asked.value))} chance of winning.</p>
              <ul>{g.game.asked.top.slice(0, 3).map((t) => <li key={t.action}><span className="bar" style={{ width: `${Math.max(2, t.p * 100)}%` }} /><span>{short(v, t.action)}</span><b>{Math.round(t.p * 100)}%</b></li>)}</ul></div>
            : <button className="link" disabled={!g.game.asked} onClick={() => { setHint(true); g.hinted() }}>What would Good Settler do here?</button>)}

          <ol className="log" aria-label="What happened">{g.game.lines.slice(0, 60).map((l) => <li key={l.n}><i style={{ background: SEATS[l.seat]!.fill, borderColor: SEATS[l.seat]!.edge }} />{l.text}</li>)}</ol>
          <div className="foot"><label><input type="checkbox" checked={g.fast} onChange={(e) => g.setFast(e.target.checked)} /> Fast opponents</label>
            <button className="link" onClick={() => { if (over || moves < 9 || confirm('Leave this game and start a new one?')) void g.restart() }}>New game</button></div>
        </div>
      </div>
    </section>
  )
}
const percent = (p: number) => (p < 0.01 ? 'less than a 1%' : `${[8, 11, 18].includes(Math.round(p * 100)) || (p >= 0.795 && p < 0.895) ? 'an' : 'a'} ${Math.round(p * 100)}%`)
const verb = (s: string) => (/^(settlement at|city at|road )/.test(s) ? `build a ${s}` : s.startsWith('robber') ? `move the ${s}` : s.startsWith('monopoly') || s.startsWith('year') ? `play ${s}` : s)

function End({ g }: { g: ReturnType<typeof useGame> }) {
  const [state, setState] = useState<'idle' | 'busy' | { text: string; id?: string }>('idle')
  const game = g.game!
  const send = async () => {
    setState('busy')
    try {
      const r = await fetch('/api/games', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seed: game.seed, token: game.token, moves: pack(game.actions), hints: game.hints }) })
      const b = (await r.json()) as { id?: string; checked?: number; problem?: string; already?: boolean }
      setState(r.ok && b.already ? { text: 'This game is already on the board.', id: b.id } : r.ok ? { text: `Checked and added. The server played it again, and all ${b.checked} moves of the other three are Good Settler's own.`, id: b.id } : { text: b.problem ?? 'The server did not take it.' })
    } catch { setState({ text: 'The server could not be reached. The game is still here, so try again.' }) }
  }
  return (
    <div className="end">
      <div className="moves"><button className="main" onClick={() => go({ page: 'game', mine: true })}>See where it turned</button><button onClick={() => void g.restart()}>Play again</button></div>
      {typeof state === 'object' ? <p>{state.text} {state.id && <button className="link" onClick={() => go({ page: 'game', id: state.id })}>Open it</button>}{!state.id && <button className="link" onClick={() => void send()}>Try again</button>}</p>
        : game.token ? <p>Add it to the public board? It keeps the moves and nothing about you. <button className="link" disabled={state === 'busy'} onClick={() => void send()}>{state === 'busy' ? 'The server is playing it again' : 'Add this game'}</button></p>
        : <p>This game started without the server, so it can't go on the public board.</p>}
    </div>
  )
}
