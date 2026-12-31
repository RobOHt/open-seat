// Plays every recorded game again, refuses to go on if one does not check, and writes the files the page reads.
// Games in study/games are added to those already published. A game with the same seed replaces the published one.
//   node study/publish.ts [worker i of n]   (without arguments: all of them, in parallel)
//   node study/publish.ts --fresh           (only the games in study/games, for the players that have some there)
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { load, root } from '../harness/node.ts'
import { pack, unpack, type Saved } from '../lib/record.ts'
import { verify } from '../lib/verify.ts'

interface Raw { seed: string; actions: number[]; won: boolean; vp: number[]; turns: number; why?: Record<string, string>; asks?: number; slips?: number }
const WHO: [string, string, string][] = [
  ['good-settler', 'Good Settler itself', 'Four copies of the same model, so this shows if the chair is fair.'],
  ['opus', 'Claude Opus 5.6', 'Reads the position as text and picks from named moves.'],
  ['sonnet', 'Claude Sonnet 5.6', 'The same harness.'],
  ['haiku', 'Claude Haiku 5.5', 'The same harness.'],
  ['haiku-numbers', 'Claude Haiku 5.5, first harness', 'The same prompts, but moves are picked by number.'],
  ['alphabeta', 'AlphaBeta', "Catanatron's search bot, two moves deep. It sees every hand and does not trade with players."],
  ['greedy', 'Simple rules', 'Most pips first, then city, settlement, card, road. No trades.'],
  ['random', 'Random moves', 'Any legal move.'],
]
const wilson = (k: number, n: number) => { const z = 1.96, p = k / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d; return [Math.max(0, c - h), Math.min(1, c + h)] }
const fresh = process.argv.includes('--fresh')
const read = (id: string): Raw[] => {
  const dir = `${root}study/games/${id}`, old = `${root}web/public/data/${id}.json`
  const mine = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort().flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as Raw | Raw[]) : []
  const seeds = new Set(mine.map((g) => g.seed))
  const kept = existsSync(old) && !(fresh && mine.length) ? (JSON.parse(readFileSync(old, 'utf8')) as (Saved & { asks?: number; slips?: number })[]).filter((g) => !seeds.has(g.seed)).map((g) => ({ ...g, actions: unpack(g.moves) })) : []
  return [...kept, ...mine]
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length

const N = 10
if (/^\d+$/.test(process.argv[2] ?? '')) {
  const e = load(), me = Number(process.argv[2]) - 1
  const turns: Record<string, number> = {}
  for (const [id] of WHO) read(id).forEach((g, i) => {
    if (i % N !== me) return
    const v = verify(e, g)
    if (!v.ok || v.won !== g.won || String(v.vp) !== String(g.vp)) throw new Error(`${id} ${g.seed}: ${v.why ?? 'the result differs'}`)
    turns[`${id} ${g.seed}`] = v.turns!
  })
  console.log(JSON.stringify(turns))
} else {
  const counts = await Promise.all(Array.from({ length: N }, (_, i) => new Promise<Record<string, number>>((ok, no) => { const c = spawn('node', [import.meta.filename, String(i + 1), ...(fresh ? ['--fresh'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] }); let o = ''; c.stdout.on('data', (d) => { o += d }); c.on('close', (x) => (x ? no(new Error('a game did not check')) : ok(JSON.parse(o)))) })))
  const turns: Record<string, number> = Object.assign({}, ...counts)
  mkdirSync(`${root}web/public/data`, { recursive: true })
  const list = WHO.flatMap(([id, name, note]) => {
    const g = read(id)
    if (!g.length) return []
    for (const x of g) x.turns = turns[`${id} ${x.seed}`]!
    if (new Set(g.map((x) => x.seed)).size !== g.length) throw new Error(`${id}: a seed was played twice`)
    writeFileSync(`${root}web/public/data/${id}.json`, JSON.stringify(g.map((x) => ({ seed: x.seed, moves: pack(x.actions), won: x.won, vp: x.vp, turns: x.turns, ...(x.why && Object.keys(x.why).length ? { why: x.why } : {}), ...(x.asks ? { asks: x.asks, slips: x.slips } : {}) }))))
    const wins = g.filter((x) => x.won).length, [low, high] = wilson(wins, g.length)
    return [{ id, name, note, games: g.length, wins, low, high, vp: mean(g.map((x) => x.vp[0]!)), turns: mean(g.map((x) => x.turns)) }]
  })
  writeFileSync(`${root}web/public/data/chair.json`, JSON.stringify(list, null, 1))
  console.log(`${Object.keys(turns).length} games played again, all correct`)
  for (const c of list) console.log(`${c.name}: ${c.wins} of ${c.games} (${(c.low * 100).toFixed(1)} to ${(c.high * 100).toFixed(1)}%), ${c.vp.toFixed(2)} points, ${c.turns.toFixed(0)} turns`)
}
