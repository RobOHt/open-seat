// Serves the page, hands out seeds, and puts a finished game on the board once it has played it again move by move.
import { DurableObject } from 'cloudflare:workers'
import wasm from '../web/public/engine/seat-fixed.wasm'
import { Engine } from '../lib/engine.ts'
import { unpack } from '../lib/record.ts'
import { verify } from '../lib/verify.ts'

interface Env { ASSETS: Fetcher; BOOK: DurableObjectNamespace<Book>; LIMITER: RateLimit; /** Signs the seeds this server hands out. */ SIGN: string }
interface Row extends Record<string, SqlStorageValue> { n: number; seed: string; moves: string; won: number; vp: string; turns: number; hints: number; at: number }
type Entry = { seed: string; moves: string; won: boolean; vp: number[]; turns: number; hints: number }

/** All games that people added. A seed can be used once. */
export class Book extends DurableObject<Env> {
  private readonly sql = this.ctx.storage.sql
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql.exec('CREATE TABLE IF NOT EXISTS games (n INTEGER PRIMARY KEY AUTOINCREMENT, seed TEXT UNIQUE, moves TEXT, won INTEGER, vp TEXT, turns INTEGER, hints INTEGER, at INTEGER)')
  }
  add(g: Entry): { id: string; fresh: boolean } {
    const old = this.find(g.seed)
    if (old) return { id: String(old), fresh: false }
    this.sql.exec('INSERT INTO games (seed, moves, won, vp, turns, hints, at) VALUES (?,?,?,?,?,?,?)', g.seed, g.moves, g.won ? 1 : 0, JSON.stringify(g.vp), g.turns, g.hints, Date.now())
    return { id: String(this.find(g.seed)), fresh: true }
  }
  find(seed: string): number | null { return this.sql.exec<{ n: number }>('SELECT n FROM games WHERE seed = ?', seed).toArray()[0]?.n ?? null }
  get(n: number) { const r = this.sql.exec<Row>('SELECT * FROM games WHERE n = ?', n).toArray()[0]; return r ? out(r) : null }
  remove(n: number) { this.sql.exec('DELETE FROM games WHERE n = ?', n) }
  board() {
    const all = this.sql.exec<Row>('SELECT n, won, vp, turns, hints, at FROM games ORDER BY n DESC LIMIT 2000').toArray()
    const mean = (f: (r: Row) => number) => (all.length ? all.reduce((a, r) => a + f(r), 0) / all.length : 0)
    return {
      games: all.length, wins: all.filter((r) => r.won).length, vp: mean((r) => (JSON.parse(r.vp) as number[])[0]!), turns: mean((r) => r.turns),
      recent: all.slice(0, 200).map((r) => ({ id: String(r.n), won: r.won === 1, vp: JSON.parse(r.vp) as number[], turns: r.turns, hints: r.hints, at: r.at })),
    }
  }
  lines() { return this.sql.exec<Row>('SELECT * FROM games ORDER BY n').toArray().map((r) => JSON.stringify(out(r))).join('\n') }
}
const out = (r: Row) => ({ id: String(r.n), seed: r.seed, moves: r.moves, won: r.won === 1, vp: JSON.parse(r.vp) as number[], turns: r.turns, hints: r.hints })

const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { 'Cache-Control': 'no-store' } })
const problem = (message: string, status: number) => json({ problem: message }, status)
const DAY = 86_400_000

async function mark(env: Env, text: string) {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SIGN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('')
}

let engine: Promise<Engine> | null = null
function model(env: Env): Promise<Engine> {
  engine ??= (async () => {
    const r = await env.ASSETS.fetch('https://assets.local/engine/good-settler.safetensors')
    if (!r.ok) throw new Error(`weights: ${r.status}`)
    const e = new Engine(wasm); e.loadWeights(await r.arrayBuffer()); return e
  })().catch((err) => { engine = null; throw err })
  return engine
}

async function add(request: Request, env: Env): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > 60_000) return problem('That is too long for a game.', 413)
  const b = await request.json<{ seed?: unknown; token?: unknown; moves?: unknown; hints?: unknown }>().catch(() => null)
  if (typeof b?.seed !== 'string' || typeof b.token !== 'string' || typeof b.moves !== 'string' || b.moves.length > 50_000 || !/^[0-9a-f]{16}$/.test(b.seed)) return problem('This is not a game record.', 400)
  const [when, sum] = b.token.split('.')
  if (!when || sum !== (await mark(env, `${b.seed}.${when}`)) || Date.now() - Number(when) > 30 * DAY) return problem('This seed did not come from this server, or it is more than 30 days old.', 400)
  const hints = Number.isInteger(b.hints) && (b.hints as number) >= 0 ? Math.min(b.hints as number, 9999) : 0
  const book = env.BOOK.get(env.BOOK.idFromName('book'))
  const known = await book.find(b.seed)
  if (known) return (await book.get(known))?.moves === b.moves ? json({ id: String(known), checked: 0, already: true }) : problem('Another game from this seed is already on the board.', 409)
  const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'none' })
  if (!success) return problem('That was a lot of games in a minute. Give it a moment.', 429)
  let actions: number[]
  try { actions = unpack(b.moves) } catch { return problem('This is not a game record.', 400) }
  const v = verify(await model(env), { seed: b.seed, actions })
  if (!v.ok) return problem(`The server played the game again and stopped, because ${v.why}.`, 422)
  const { id } = await book.add({ seed: b.seed, moves: b.moves, won: v.won!, vp: v.vp!, turns: v.turns!, hints })
  return json({ id, checked: v.checked, won: v.won })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url), book = () => env.BOOK.get(env.BOOK.idFromName('book'))
    if (url.pathname.startsWith('/api/')) {
      if (!env.SIGN) return problem('The server is not set up.', 503)
      if (url.pathname === '/api/seed') { const seed = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join(''), when = String(Date.now()); return json({ seed, token: `${when}.${await mark(env, `${seed}.${when}`)}` }) }
      if (url.pathname === '/api/games' && request.method === 'POST') return add(request, env)
      if (url.pathname === '/api/board') return json(await book().board())
      if (url.pathname === '/api/games.jsonl') return new Response(await book().lines(), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } })
      const one = /^\/api\/games\/(\d{1,9})$/.exec(url.pathname)
      if (one && request.method === 'DELETE') { if (request.headers.get('authorization') !== `Bearer ${env.SIGN}`) return problem('Nothing here.', 404); await book().remove(Number(one[1])); return json({ removed: one[1] }) }
      if (one) { const g = await book().get(Number(one[1])); return g ? json(g) : problem('This game is not here.', 404) }
      return problem('Nothing here.', 404)
    }
    const page = await env.ASSETS.fetch(request)
    if (page.status !== 200) return page
    const kept = new Response(page.body, page)
    // Hashed files never change. The weights are the released file and change only with its name.
    if (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.safetensors')) kept.headers.set('Cache-Control', 'public, max-age=31536000, immutable')
    return kept
  },
}
