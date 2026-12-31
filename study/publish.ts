// Plays every recorded game again, refuses to go on if one does not check, and writes the files the page reads.
//   node study/publish.ts [worker i of n]   (without arguments: all of them, in parallel)
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { load, root } from '../harness/node.ts'
import { pack } from '../lib/record.ts'
import { verify } from '../lib/verify.ts'

interface Raw { seed: string; actions: number[]; won: boolean; vp: number[]; turns: number; why?: Record<string, string>; asks?: number; slips?: number }
const WHO: [string, string, string][] = [
  ['good-settler', 'Good Settler itself', 'Four copies of the same model, so this shows how even the chair is.'],
  ['opus', 'Claude Opus 5.6', 'Reads the position as text and picks from named moves.'],
  ['sonnet', 'Claude Sonnet 5.6', 'The same harness.'],
  ['haiku', 'Claude Haiku 5.5', 'The same harness.'],
  ['haiku-numbers', 'Claude Haiku 5.5, first harness', 'The same prompts, but moves are picked by number.'],
  ['alphabeta', 'AlphaBeta', "Catanatron's search bot, two moves deep. It sees every hand and does not trade with players."],
  ['greedy', 'Simple rules', 'Most pips first, then city, settlement, card, road. No trades.'],
  ['random', 'Random moves', 'Any legal move.'],
]
const wilson = (k: number, n: number) => { const z = 1.96, p = k / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d; return [Math.max(0, c - h), Math.min(1, c + h)] }
const read = (id: string): Raw[] => {
  const dir = `${root}study/games/${id}`
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as Raw | Raw[])
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length

const N = 10
if (process.argv[2]) {
  const e = load(), me = +process.argv[2] - 1
  let n = 0
  for (const [id] of WHO) read(id).forEach((g, i) => {
    if (i % N !== me) return
    const v = verify(e, g)
    if (!v.ok || v.won !== g.won || String(v.vp) !== String(g.vp) || v.turns !== g.turns) throw new Error(`${id} ${g.seed}: ${v.why ?? 'the result differs'}`)
    n++
  })
  console.log(n)
} else {
  const counts = await Promise.all(Array.from({ length: N }, (_, i) => new Promise<number>((ok, no) => { const c = spawn('node', [import.meta.filename, String(i + 1)], { stdio: ['ignore', 'pipe', 'inherit'] }); let o = ''; c.stdout.on('data', (d) => { o += d }); c.on('close', (x) => (x ? no(new Error('a game did not check')) : ok(Number(o)))) })))
  mkdirSync(`${root}web/public/data`, { recursive: true })
  const list = WHO.flatMap(([id, name, note]) => {
    const g = read(id)
    if (!g.length) return []
    if (new Set(g.map((x) => x.seed)).size !== g.length) throw new Error(`${id}: a seed was played twice`)
    writeFileSync(`${root}web/public/data/${id}.json`, JSON.stringify(g.map((x) => ({ seed: x.seed, moves: pack(x.actions), won: x.won, vp: x.vp, turns: x.turns, ...(x.why && Object.keys(x.why).length ? { why: x.why } : {}), ...(x.asks ? { asks: x.asks, slips: x.slips } : {}) }))))
    const wins = g.filter((x) => x.won).length, [low, high] = wilson(wins, g.length)
    return [{ id, name, note, games: g.length, wins, low, high, vp: mean(g.map((x) => x.vp[0]!)), turns: mean(g.map((x) => x.turns)) }]
  })
  writeFileSync(`${root}web/public/data/chair.json`, JSON.stringify(list, null, 1))
  console.log(`${counts.reduce((a, b) => a + b, 0)} games played again, all correct`)
  for (const c of list) console.log(`${c.name}: ${c.wins} of ${c.games} (${(c.low * 100).toFixed(1)} to ${(c.high * 100).toFixed(1)}%), ${c.vp.toFixed(2)} points, ${c.turns.toFixed(0)} turns`)
}
