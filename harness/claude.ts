// Claude in the open seat, through the Claude Code command line.
//   node harness/claude.ts <haiku|sonnet|opus> <first seed> <games> [at once]
//   STYLE=numbers uses the first version of the harness, where moves are picked by their number in the list.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { seedOf } from '../lib/engine.ts'
import { A, FLAG } from '../lib/view.ts'
import { playGame, type Decision, type Player } from './chair.ts'
import { load, root } from './node.ts'
import { discardMoves, key, listed, offerMoves, option, position, read, rules, type Style } from './say.ts'

const MODELS: Record<string, string> = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' }
const cwd = mkdtempSync(join(tmpdir(), 'seat-'))
const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|AWS)/.test(k)))
const STYLE: Style = process.env.STYLE === 'numbers' ? 'numbers' : 'names'
let spent = 0, calls = 0

function call(model: string, prompt: string): Promise<string> {
  return new Promise((ok, no) => {
    const args = ['-p', '--model', model, '--system-prompt', rules(STYLE), '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--effort', process.env.EFFORT ?? 'low', '--output-format', 'json', '--no-session-persistence']
    const c = spawn('claude', args, { cwd, env })
    let out = '', err = ''
    const t = setTimeout(() => c.kill('SIGKILL'), 180_000)
    c.stdout.on('data', (d) => { out += d })
    c.stderr.on('data', (d) => { err += d })
    c.on('error', no)
    c.on('close', (code) => {
      clearTimeout(t)
      let r: { result?: string; is_error?: boolean; total_cost_usd?: number }
      try { r = JSON.parse(out) } catch { return no(new Error(`exit ${code} ${err.slice(0, 200)} ${out.slice(0, 200)}`)) }
      spent += r.total_cost_usd ?? 0
      calls++
      if (r.is_error) no(new Error(r.result ?? 'error'))
      else ok(r.result ?? '')
    })
    c.stdin.end(prompt)
  })
}

export class Claude implements Player {
  plan = ''
  slips = 0
  asks = 0
  offers = 0
  turn = -1
  log: { prompt: string; reply: string }[] = []
  private readonly model: string
  constructor(model: string) { this.model = model }

  async decide(d: Decision) {
    const v = d.v
    if (v.turn !== this.turn) { this.turn = v.turn; this.offers = 0 }
    const free = v.flag === FLAG.none && !v.setup && v.dice > 0
    const mayOffer = free && this.offers < 2 && d.legal.some((a) => a >= A.give && a < A.open)
    const discard = v.flag === FLAG.discard
    const due = v.players[0]!.toDiscard
    const l = listed(d.legal)
    if (!discard && !mayOffer && l.length === 1) return { moves: l }
    let trouble = ''
    for (let go = 0; go < 3; go++) {
      const prompt = [
        position(v, d.news),
        this.plan && `Your plan so far: ${this.plan}`,
        discard ? `A 7 was rolled. Discard exactly ${due} cards.` : `Your moves:\n${l.map((a, i) => `${STYLE === 'numbers' ? `${i + 1}.` : `${key(v, a)}:`} ${option(v, a)}`).join('\n')}`,
        free && (mayOffer ? `You may offer a trade to the table (${2 - this.offers} left this turn).` : 'You cannot offer another trade this turn.'),
        trouble,
      ].filter(Boolean).join('\n\n')
      const reply = await this.ask(prompt)
      const a = read(reply)
      let moves: number[] | null = null
      if (a && discard) moves = discardMoves(a)
      else if (a?.offer && mayOffer) moves = offerMoves(a)
      else if (a && STYLE === 'numbers') moves = l[Number(a.move) - 1] === undefined ? null : [l[Number(a.move) - 1]!]
      else if (a) { const m = l.find((x) => key(v, x) === a.move); moves = m === undefined ? null : [m] }
      if (a && moves && d.can(moves) && (!discard || moves.length === due)) {
        if (moves.at(-1) === A.open) this.offers++
        this.plan = String(a.plan ?? this.plan).slice(0, 300)
        return { moves, why: String(a.why ?? '').slice(0, 300) || undefined }
      }
      this.slips++
      trouble = `Your last answer could not be played${a?.offer ? ' (you must hold what you give, and somebody must have enough cards)' : ''}. Answer again with one JSON object.`
    }
    // Three answers that can't be played: end the turn if possible, otherwise take the first legal move.
    if (discard) return { moves: v.players[0]!.resources.flatMap((c, r) => Array<number>(c).fill(A.discard + r)).slice(0, due) }
    return { moves: [l.includes(A.end) ? A.end : l.includes(A.decline) ? A.decline : l[0]!] }
  }

  private async ask(prompt: string): Promise<string> {
    for (let wait = 0; ; wait++) {
      try {
        const reply = await call(this.model, prompt)
        this.asks++
        this.log.push({ prompt, reply })
        return reply
      } catch (e) {
        if (wait > 5 || /limit/i.test(String(e))) throw e
        await new Promise((r) => setTimeout(r, 4000 * (wait + 1)))
      }
    }
  }
}

if (import.meta.main) {
  const [who = 'haiku', first = '0', games = '1', at = '8'] = process.argv.slice(2)
  const dir = `${root}study/games/${who}${STYLE === 'numbers' ? '-numbers' : ''}`
  mkdirSync(dir, { recursive: true })
  const todo = Array.from({ length: +games }, (_, i) => +first + i).filter((s) => !existsSync(`${dir}/${s}.json`))
  await Promise.all(Array.from({ length: Math.min(+at, todo.length) }, async () => {
    const e = load()
    for (let s = todo.shift(); s !== undefined; s = todo.shift()) {
      const p = new Claude(MODELS[who]!)
      try {
        const g = await playGame(e, seedOf(s), p)
        writeFileSync(`${dir}/${s}.json`, JSON.stringify({ ...g, asks: p.asks, slips: p.slips }))
        if (process.env.LOG) writeFileSync(`${root}study/out/${who}-${STYLE}-${s}.log.json`, JSON.stringify(p.log, null, 1))
        console.log(`${who} seed ${s}: ${g.won ? 'WON' : 'lost'} ${g.vp} in ${g.turns} turns, ${p.asks} asks, ${p.slips} slips, $${spent.toFixed(2)} so far, ${calls} calls`)
      } catch (err) {
        console.log(`${who} seed ${s} stopped: ${String(err).slice(0, 300)}`)
        if (/limit/i.test(String(err))) return
      }
    }
  }))
}
