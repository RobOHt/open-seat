import { useEffect, useState } from 'react'
import { Chair, type Challenger } from './Chair.tsx'
import { Inside } from './Inside.tsx'
import { Play } from './Play.tsx'
import { Replay } from './Replay.tsx'
import { Roads } from './Roads.tsx'
import { href, useRoute } from './route.ts'

const TABS = [['play', 'Play'], ['chair', 'Who has won'], ['roads', 'Road rules'], ['inside', 'How it works']] as const
export function App() {
  const r = useRoute()
  const [all, setAll] = useState<Challenger[] | null>(null)
  useEffect(() => { void fetch('/data/chair.json').then((x) => x.json()).then((x) => setAll(x as Challenger[]), () => setAll([])) }, [])
  const who = r.page !== 'game' ? '' : r.mine ? 'You' : r.from ? (all?.find((c) => c.id === r.from)?.name ?? 'The chair') : 'The player'
  return (
    <>
      <header><a className="brand" href="#/">Open Seat</a><nav>{TABS.map(([p, t]) => <a key={p} href={href({ page: p })} aria-current={r.page === p ? 'page' : undefined}>{t}</a>)}</nav></header>
      <main>
        {r.page === 'play' && <><Play /><section className="page intro"><h1>One chair, three Good Settlers</h1><p>Good Settler is the open model Good Start Labs released in December 2026. It peaked at 1670 in ranked play against people. Here three copies of it play in your browser, and the fourth chair is free. First to 10 points wins. Four equal players would each win a quarter of the games.</p><p>People can take the chair, and so can a language model or an older bot. <a href={href({ page: 'chair' })}>See who has won so far</a>.</p></section></>}
        {r.page === 'game' && <Replay route={r} who={who} />}
        {r.page === 'chair' && <Chair all={all} />}
        {r.page === 'roads' && <Roads />}
        {r.page === 'inside' && <Inside />}
      </main>
      <footer><p>Made by Robin Zhong. Not affiliated with Good Start Labs or the publishers of the board game. The engine and the weights are theirs, under the Apache License 2.0. <a href="https://github.com/RobOHt/open-seat">Code and data</a></p></footer>
    </>
  )
}
