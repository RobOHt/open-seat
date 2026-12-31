// Lists recorded language model games that no longer replay (made with another build of the engine).  node study/recheck.ts <who> [--move]
import { mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { load, root } from '../harness/node.ts'
import { verify } from '../lib/verify.ts'
const who = process.argv[2]!, dir = `${root}study/games/${who}`, e = load(), bad: string[] = []
for (const f of readdirSync(dir)) { const v = verify(e, JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'))); if (!v.ok) bad.push(f) }
if (process.argv.includes('--move')) { mkdirSync(`${root}study/out/stale-${who}`, { recursive: true }); for (const f of bad) renameSync(`${dir}/${f}`, `${root}study/out/stale-${who}/${f}`) }
console.log(who, bad.length, 'of', readdirSync(dir).length, bad.join(' '))
