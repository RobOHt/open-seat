import { useEffect, useState } from 'react'
interface Study {
  parity: { moves: number; same: number; games: number }
  calibration: { games: number; values: number; bins: { said: number; won: number; n: number }[]; raw: { said: number; won: number; n: number }[] }
  harness: { games: number; namesVp: number; numbersVp: number; gap: number; low: number; high: number; namesWins: number; numbersWins: number; namesSaid: number; namesWrong: number; numbersSaid: number; numbersWrong: number }
}
/** The group of positions the model puts nearest to 45%. */
const mid = (s: Study) => { const b = s.calibration.raw.reduce((a, x) => (Math.abs(x.said - 0.45) < Math.abs(a.said - 0.45) ? x : a)); return { said: Math.round(b.said * 100), won: Math.round(b.won * 100) } }
const n0 = (x: number) => x.toLocaleString('en')

export function Inside() {
  const [s, setS] = useState<Study | null>(null)
  useEffect(() => { void fetch('/data/study.json').then((r) => r.json()).then((x) => setS(x as Study), () => {}) }, [])
  return (
    <section className="page">
      <h1>How it works</h1>
      <p>Good Start Labs released Good Settler as a C++ engine, a PyTorch model and 18 MB of weights. To play it you needed Python and a compiler. Here the engine and the network are one WebAssembly file of 68 KB, and it reads their weights file as it is. A move takes about 6 ms on one core of an M6, with no PyTorch and no server.</p>
      <h2>The same player, move for move</h2>
      <p>The network is written again in plain C++. {s && <>I compared it with their Python package at {n0(s.parity.moves)} moves in {s.parity.games} games, and it chose the same move {s.parity.same === s.parity.moves ? 'every time' : `${n0(s.parity.same)} times`}. </>}It also gives the same bits in every browser, on the server and in a native build, because it avoids the instructions that may round differently. That is what lets the server check a game by playing it again.</p>
      <p>The three opponents use the trade limits from <code>rules="online"</code>, which their documentation calls closest to the rated setup. The engine here has the <a href="#/roads">road rules patch</a>.</p>

      <h2>Can you trust the win chance?</h2>
      {s && <><p>Nearly, straight from the model. In the middle it is too hopeful. Where it says {mid(s).said}%, seats won {mid(s).won}% of the time. I fitted a curve on {n0(s.calibration.games)} games of the model against itself to correct that, and tested it on as many new ones. The chart shows the new ones.</p><Calibration c={s.calibration} />
        <p>It is a chance against three Good Settlers, for somebody who goes on playing like one. If you play differently, it can be wrong about you.</p></>}

      <h2>What Claude gets to see</h2>
      <p>Each decision is one prompt with the position in words, the open spots nearby, its own plan from last time, and the legal moves. It answers with a move, a reason and a new plan. It can offer a trade or discard in one answer. You can read the reasons in the replays.</p>
      {s && <p>The first version of this harness numbered the moves. Haiku would explain why spot 40 was best and answer 40, which was a different spot in the list. That happened in {s.harness.numbersWrong} of {s.harness.numbersSaid} opening placements where its reason starts with a spot number. With named moves it happened in {s.harness.namesWrong} of {s.harness.namesSaid}. On the same {s.harness.games} boards it then scored {s.harness.namesVp.toFixed(2)} points on average, up from {s.harness.numbersVp.toFixed(2)}. The 95% range of that difference runs from {s.harness.low.toFixed(2)} to {s.harness.high.toFixed(2)}, so it may be small. In wins there is nothing to see, {s.harness.namesWins} with names and {s.harness.numbersWins} with numbers.</p>}

      <h2>A game is a training record</h2>
      <p>A record holds the seed and the moves in about a kilobyte. A small script plays it again and writes the 1084 numbers their model sees, the legal moves, the move played and the result, under the names their fine-tuning script uses.</p>
      <pre><code>{`curl -O https://open-seat.robinzhongsh2.workers.dev/api/games.jsonl
python tools/dataset.py games.jsonl people.npz`}</code></pre>

      <h2>What this does not show</h2>
      <ul>
        <li>These are not the conditions of their rated games. People there can make counter-offers and chat, and this engine can't.</li>
        <li>Claude ran at low effort and gets one question per decision. A better harness could do better.</li>
        <li>The model saw the released engine's road rules when it was trained. The patch changes them.</li>
        <li>The people on the board chose to add their games, so their win rate is not a fair sample.</li>
      </ul>
    </section>
  )
}

function Calibration({ c }: { c: Study['calibration'] }) {
  const W = 560, H = 330, x = (p: number) => 46 + p * (W - 66), y = (p: number) => 12 + (1 - p) * (H - 60)
  const dots = (b: { said: number; won: number }[]) => b.map((d) => `${x(d.said).toFixed(1)},${y(d.won).toFixed(1)}`).join(' ')
  return (
    <figure className="chart calib">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="How often seats won, by the chance the model gave them, before and after the correction">
        {[0, 0.25, 0.5, 0.75, 1].map((p) => <g key={p}><path d={`M${x(0)} ${y(p)}H${x(1)}`} className="grid" /><text x={x(0) - 8} y={y(p) + 4}>{p * 100}%</text><text x={x(p)} y={H - 30} className="mid">{p * 100}%</text></g>)}
        <path d={`M${x(0)} ${y(0)}L${x(1)} ${y(1)}`} className="even" />
        <polyline points={dots(c.raw)} fill="none" stroke="#c0785c" strokeWidth="2" strokeDasharray="5 4" /><polyline points={dots(c.bins)} fill="none" stroke="#0b5a66" strokeWidth="3" />
        {c.bins.map((d) => <circle key={d.said} cx={x(d.said)} cy={y(d.won)} r="4.5" fill="#0b5a66" />)}
        <text x={x(0.72)} y={y(0.42)} className="tag" style={{ fill: '#a55a3e' }}>straight from the model</text><text x={x(0.5)} y={y(0.66)} className="tag end" style={{ fill: '#0b5a66' }}>corrected</text>
        <text x={x(0.5)} y={H - 8} className="mid">chance the model gave</text>
      </svg>
      <figcaption>How often the seat really won. On the dashed diagonal both agree.</figcaption>
    </figure>
  )
}
