// Tries to get games past the server that should not be on the board.   node tests/uat/api.ts <url>
import { load } from '../../harness/node.ts'
import { pack } from '../../lib/record.ts'
const url = process.argv[2] ?? 'http://localhost:8787', origin = new URL(url).origin
const post = async (b: unknown) => { const r = await fetch(`${origin}/api/games`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof b === 'string' ? b : JSON.stringify(b) }); return { status: r.status, body: (await r.json()) as { problem?: string; id?: string; checked?: number; already?: boolean } } }
let bad = 0
const want = (name: string, ok: boolean, got: unknown) => { console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(got)); if (!ok) bad++ }
const { seed, token } = (await (await fetch(`${origin}/api/seed`)).json()) as { seed: string; token: string }
const e = load(), actions: number[] = []
e.reset(seed); let r = 5
while (!e.done()) { let a = e.actor() ? e.think(true) : -1; if (a < 0) { const l = e.legalActions(); r = (r * 48271) % 2147483647; a = l[r % l.length]! } e.step(a); actions.push(a) }
let x = await post('{'); want('broken JSON', x.status === 400, x)
x = await post({ seed, token: token.replace(/.$/, (c) => (c === '0' ? '1' : '0')), moves: pack(actions) }); want('a token that is not ours', x.status === 400, x)
x = await post({ seed: seed.replace(/^./, (c) => (c === '0' ? '1' : '0')), token, moves: pack(actions) }); want('another seed', x.status === 400, x)
x = await post({ seed, token, moves: pack(actions.slice(0, -1)) }); want('a game without its end', x.status === 422, x)
x = await post({ seed, token, moves: 'zz'.repeat(30000) }); want('far too long', x.status === 413 || x.status === 400, x)
e.reset(seed); const other = actions.slice()
for (let i = 0; i < actions.length; i++) { const l = e.legalActions(); if (e.actor() && l.length > 1 && i > 80) { other[i] = l.find((a) => a !== actions[i])!; break } e.step(actions[i]!) }
x = await post({ seed, token, moves: pack(other) }); want('one changed move of an opponent', x.status === 422 && /not what Good Settler plays/.test(x.body.problem ?? ''), x)
const t = Date.now(); x = await post({ seed, token, moves: pack(actions), hints: 2 }); want(`the real game, ${Date.now() - t} ms`, x.status === 200 && (x.body.checked ?? 0) > 50, x)
const id = x.body.id
x = await post({ seed, token, moves: pack(actions) }); want('the same game twice', x.status === 200 && x.body.already === true && x.body.id === id, x)
x = await post({ seed, token, moves: '0000' }); want('junk on a used seed', x.status === 409, x)
const g = (await (await fetch(`${origin}/api/games/${id}`)).json()) as { moves: string; hints: number }; want('it can be read again', g.moves === pack(actions) && g.hints === 2, { id })
want('an unknown game', (await fetch(`${origin}/api/games/99999999`)).status === 404, 404)
want('it is in the lines', (await (await fetch(`${origin}/api/games.jsonl`)).text()).includes(seed), id)
console.log('added game', id)
process.exit(bad ? 1 : 0)
