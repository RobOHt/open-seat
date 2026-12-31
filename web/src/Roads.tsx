import { useEffect, useState } from 'react'
import { Engine } from '../../lib/engine.ts'
import { unpack } from '../../lib/record.ts'
import { EDGE_NODES, NODE_XY } from '../../lib/topology.ts'
import { A, view, type View } from '../../lib/view.ts'
import { Board } from './Board.tsx'

const COLOR = ['Red', 'Blue', 'White', 'Plum']
interface Case { kind: 'through' | 'short' | 'tie' | 'order'; seed: string; moves: string; action: number; /** Road lengths and title if every road counted. */ any?: number[]; anyTitle?: number }
interface Counts { games: number; moves: number; offered: number; built: number; short: number; order: number; randomGames: number; randomTies: number }
interface Result { c: Case; v: View; after: View; seat: number; released: Answer; fixed: Answer }
interface Answer { legal: boolean; roads: number[]; title: number }

let engines: Promise<[Engine, Engine]> | null = null
const both = () => (engines ??= Promise.all(['released', 'fixed'].map(async (n) => new Engine(await WebAssembly.compileStreaming(fetch(`/engine/seat-${n}.wasm`))))) as Promise<[Engine, Engine]>)

/** Brings the released engine to the position, hands the same bytes to the patched one, and asks both. */
export function ask([rel, fix]: [Engine, Engine], c: Case): Result {
  rel.reset(c.seed)
  for (const a of unpack(c.moves)) rel.step(a)
  fix.reset(c.seed); fix.state().set(rel.state()); fix.x.seat_refresh(0)
  const v = view(rel), seat = rel.actor()
  const answer = (e: Engine): Answer => {
    const legal = e.legal(c.action)
    e.copy(0, 1)
    if (legal) e.step(c.action, 1)
    const w = view(e, 1)
    return { legal, roads: w.players.map((p) => p.road), title: w.longest }
  }
  const released = answer(rel), fixed = answer(fix)
  return { c, v, after: view(rel, 1), seat, released, fixed }
}

const TEXT = {
  through: {
    title: 'A road goes on past an opponent',
    rule: "Question 40 of the publisher's FAQ asks if a road can go through another player's settlement. The answer is no, because a new road has to connect to your own road, settlement or city.",
    why: 'This looks deliberate. A comment in the source says a road may go on from a place the player reached earlier, even with an enemy building on it. Catanatron did the same until a fix in July 2026. The dashed line is the road in question, and Good Settler built it.',
  },
  short: {
    title: 'A road between two opponents is one short',
    rule: 'A comment in the engine says that a road ending at an opponent counts if it was there first. When that is true at both ends, the last piece still gets lost.',
    why: 'This changed who held the longest road in two of the games. In this one Red takes the title from Plum with the dashed road and wins two moves later. The two roads are equally long, so Plum should have kept it.',
  },
  tie: {
    title: 'After a cut, a tie still has a winner',
    rule: 'Question 28 is about a longest road that gets cut. If more than one player has the longest road after that, none of them receives the card.',
    why: 'The released engine gives it to the tied player who comes first in seat order, and that is worth two points.',
  },
  order: {
    title: 'Does it matter who was there first?',
    rule: "A comment in the engine says a road that ends at an opponent's building counts only if it was there before the opponent. I kept that rule. I did not find it in the FAQ, which calls the longest road a continuous road connecting two intersections.",
    why: 'So this is a question, not a bug report. If it follows the site where the model was rated, it is right as it is.',
  },
}

export function Roads() {
  const [r, setR] = useState<{ counts: Counts; agree?: { compared: number; differ: number; apart: number; patched: number }; results: Result[] } | null>(null), [trouble, setTrouble] = useState('')
  useEffect(() => { void (async () => { const [e, d] = await Promise.all([both(), fetch('/data/roads.json').then((x) => x.json() as Promise<{ counts: Counts; agree?: { compared: number; differ: number; apart: number; patched: number }; cases: Case[] }>)]); setR({ counts: d.counts, agree: d.agree, results: d.cases.map((c) => ask(e, c)) }) })().catch((e: Error) => setTrouble(e.message)) }, [])
  const n = r?.counts, agree = r?.agree
  return (
    <section className="page wide">
      <h1>Where the released engine differs on roads</h1>
      <p>I read the engine's source before building on it. In three places its roads differ from the game or from its own comments, and the documentation does not list them. The engine derives from fastCatan, so they may be older than this release. Both engines run on this page, the released one and the one with my patch, and they get the same bytes.</p>
      {n && <p>All three are rare. In {num(n.games)} games of the released model against itself, a road through an opponent was on offer in {n.offered} games and it built one in {n.built}. A road counted short moved the title in {n.short}. The tie never came up there. It took {num(n.randomGames)} games of random moves to see it {n.randomTies} times.</p>}
      {trouble && <p className="trouble">{trouble}</p>}
      {r?.results.filter((x) => x.c.kind !== 'order').map((x) => <CaseView key={x.c.kind} x={x} />)}
      <h2>The patch</h2>
      <p>It changes one source file, adds six tests to their suite and updates the page on rules. Three of the six fail on the released engine, one for each of the points above. The stored hashes in the engine test had to be made again, because they hold the old behaviour. The rest of the suite passes as before.</p>
      {agree && <p>Catanatron is a separate open source engine. I compared its legal moves with both engines at {num(agree.compared)} positions from its bot's games. {agree.apart} of those positions tell the two engines apart, and at {agree.patched === agree.apart ? `all ${agree.apart}` : agree.patched} of them Catanatron agrees with the patch{agree.differ ? '' : '. At the others all three agree'}.</p>}
      <p><a href="https://github.com/RobOHt/open-seat/blob/main/engine/patches/road-rules.patch">Read the patch</a></p>
      <h2 className="ask-title">One question</h2>
      {n && <p>If every road counted up to the building that ends it, somebody else would have held the longest road at some point in {n.order} of the same {num(n.games)} games.</p>}
      {r?.results.filter((x) => x.c.kind === 'order').map((x) => <CaseView key={x.c.kind} x={x} />)}
    </section>
  )
}
const num = (x: number) => x.toLocaleString('en')

function CaseView({ x }: { x: Result }) {
  const t = TEXT[x.c.kind], who = COLOR[x.seat]!, road = x.c.action >= A.road && x.c.action < A.roll
  const shown = x.c.kind === 'through' ? x.v : x.after
  const [ax, ay] = NODE_XY[EDGE_NODES[road ? x.c.action - A.road : 0]![0]]!, [bx, by] = NODE_XY[EDGE_NODES[road ? x.c.action - A.road : 0]![1]]!
  const say = (a: Answer) => x.c.kind === 'through' ? (a.legal ? `${who} may build here` : `${who} may not build here`)
    : `${a.title < 0 ? 'Nobody has the longest road' : `${COLOR[a.title]} has the longest road`}`
  const other = x.c.kind === 'order' ? { legal: true, roads: x.c.any!, title: x.c.anyTitle === 255 ? -1 : x.c.anyTitle! } : x.fixed
  const lengths = (a: Answer) => a.roads.map((l, i) => `${COLOR[i]} ${l}`).join(', ')
  return (
    <article className="case">
      <div className="mapped"><Board v={shown} label={t.title} last={!road ? { kind: 'node', i: x.c.action } : null} />
        {road && <svg className="over" viewBox="-268 -240 536 480" aria-hidden="true"><path d={`M${ax * 50} ${ay * 50}L${bx * 50} ${by * 50}`} className="ask" /></svg>}</div>
      <div><h2>{t.title}</h2><p>{t.rule}</p>
        <div className="answers"><div><b>Released engine</b>{say(x.released)}{x.c.kind !== 'through' && <span className="note"><br />{lengths(x.released)}</span>}</div><div><b>{x.c.kind === 'order' ? 'If every road counted' : 'With the patch'}</b>{say(other)}{x.c.kind !== 'through' && <span className="note"><br />{lengths(other)}</span>}</div></div>
        <p>{t.why}</p></div>
    </article>
  )
}
