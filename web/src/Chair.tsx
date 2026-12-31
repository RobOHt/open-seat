import { useEffect, useState } from 'react'
import { href } from './route.ts'
export interface Challenger { id: string; name: string; note: string; games: number; wins: number; low: number; high: number; vp: number; turns: number }
interface Person { id: string; won: boolean; vp: number[]; turns: number; hints: number; at: number }
export const wilson = (k: number, n: number): [number, number] => { if (!n) return [0, 1]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d; return [Math.max(0, c - h), Math.min(1, c + h)] }
const pct = (x: number) => `${Math.round(x * 100)}%`

export function Chair({ all }: { all: Challenger[] | null }) {
  const [people, setPeople] = useState<{ games: number; wins: number; vp: number; turns: number; recent: Person[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => { void fetch('/api/board').then((r) => (r.ok ? r.json() : null)).then((b) => setPeople(b as typeof people), () => {}) }, [])
  const rows = [...(all ?? [])]
  if (people?.games) { const [low, high] = wilson(people.wins, people.games); rows.push({ id: 'people', name: 'People on this page', note: 'Games that visitors chose to add.', games: people.games, wins: people.wins, low, high, vp: people.vp, turns: people.turns }) }
  rows.sort((a, b) => b.wins / b.games - a.wins / a.games || b.vp - a.vp)
  return (
    <section className="page wide">
      <h1>Who has won from the chair</h1>
      <p>Everyone plays the same seat against the same three opponents, Good Settler with the part of its ranked trade limits that was released. An equal player wins 25%. The bars show the 95% range.</p>
      <div className="ranks">
        {rows.map((c) => (
          <div key={c.id} className="rank">
            <div className="name"><b>{c.name}</b><span>{c.note}</span></div>
            <div className="win"><strong>{pct(c.wins / c.games)}</strong><span>{c.wins} of {c.games}</span></div>
            <div className="range" role="img" aria-label={`Between ${pct(c.low)} and ${pct(c.high)}`}><i className="even" /><span style={{ left: `${c.low * 200}%`, width: `${Math.max(0.6, (Math.min(c.high, 0.5) - c.low) * 200)}%` }} /><em style={{ left: `${Math.min(1, (c.wins / c.games) * 2) * 100}%` }} /></div>
            <div className="mean">{c.vp.toFixed(1)} points on average</div>
            <button className="link" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Close' : 'Watch games'}</button>
            {open === c.id && (c.id === 'people' ? <Games list={people!.recent.map((p) => ({ link: href({ page: 'game', id: p.id }), won: p.won, vp: p.vp, turns: p.turns, hints: p.hints }))} /> : <Recorded id={c.id} />)}
          </div>
        ))}
        {!all && <p>Loading.</p>}
      </div>
      {people && !people.games && <p>Nobody has added a game of their own yet. <a href="#/">Take the chair</a>.</p>}
      <h2>Every game here can be checked</h2>
      <p>A game is stored as its seed and its moves. The server plays each one again before it goes on the board. Every move has to be legal, and every move of the three opponents has to be exactly what Good Settler plays in that position. That works because the model gives the same bits in every browser, on the server and in the command line tool.</p>
      <p>It does not stop everything. The page has to know the seed to roll the dice, so somebody who reads the memory of their own browser could look ahead. A script can take the chair too, and people choose which games they add. The number of hints is what the page reports.</p>
      <p><a href="/api/games.jsonl">All games people added, as JSON lines</a></p>
    </section>
  )
}
function Recorded({ id }: { id: string }) {
  const [g, set] = useState<{ won: boolean; vp: number[]; turns: number }[] | null>(null)
  useEffect(() => { void fetch(`/data/${id}.json`).then((r) => r.json()).then((x) => set(x as typeof g)) }, [id])
  return g ? <Games list={g.map((x, n) => ({ ...x, link: href({ page: 'game', from: id, n }) }))} /> : <p>Loading.</p>
}
function Games({ list }: { list: { link: string; won: boolean; vp: number[]; turns: number; hints?: number }[] }) {
  const [n, more] = useState(24)
  const sorted = [...list].sort((a, b) => Number(b.won) - Number(a.won) || b.vp[0]! - a.vp[0]!)
  return <div className="games">{sorted.slice(0, n).map((g) => <a key={g.link} href={g.link} className={g.won ? 'won' : ''}><b>{g.vp[0]}</b>{g.won ? 'won' : 'points'}, {g.turns} turns{g.hints ? `, ${g.hints} hints` : ''}</a>)}{list.length > n && <button className="link" onClick={() => more(n + 48)}>Show more of {list.length}</button>}</div>
}
