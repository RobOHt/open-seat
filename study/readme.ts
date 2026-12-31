// Writes the numbers in README.md from the data files. `node study/readme.ts --check` fails if they differ.
import { readFileSync, writeFileSync } from 'node:fs'
const root = new URL('..', import.meta.url).pathname
const data = (f: string) => JSON.parse(readFileSync(`${root}web/public/data/${f}.json`, 'utf8'))
const chair = data('chair') as { name: string; games: number; wins: number; low: number; high: number; vp: number }[]
const s = data('study'), r = data('roads'), n = (x: number) => x.toLocaleString('en'), p = (x: number) => `${(x * 100).toFixed(1)}%`
const h = s.harness
const parts: Record<string, string> = {
  results: ['| in the chair | won | 95% range | points on average |', '|---|---|---|---|', ...[...chair].sort((a, b) => b.wins / b.games - a.wins / a.games || b.vp - a.vp).map((c) => `| ${c.name} | ${c.wins} of ${c.games} | ${p(c.low)} to ${p(c.high)} | ${c.vp.toFixed(1)} |`)].join('\n'),
  parity: `Against the Python package it chose the same move at ${n(s.parity.same)} of ${n(s.parity.moves)} moves in ${s.parity.games} games (released and patched engine, with and without \`rules="online"\`, in \`study/parity.txt\`). A move takes about 6 ms on one core of an M6.`,
  roads: `They are rare. In ${n(r.counts.games)} games of the released model against itself, a road through an opponent was on offer in ${r.counts.offered} games and built in ${r.counts.built}. A road counted short moved the title in ${r.counts.short}. The tie never came up. In ${n(r.counts.randomGames)} games of random moves the tie came up ${r.counts.randomTies} times.${r.agree ? ` [Catanatron](https://github.com/bcollazo/catanatron), a separate engine, listed the same legal moves as the patched one at ${r.agree.differ ? `all but ${r.agree.differ} of` : 'all'} ${n(r.agree.compared)} positions I compared.` : ''}`,
  harness: `The first version numbered the moves. Haiku explained why spot 40 was best and answered 40, which was another spot in the list. That happened in ${h.numbersWrong} of ${h.numbersSaid} opening placements whose reason starts with a spot number, and in ${h.namesWrong} of ${h.namesSaid} once moves had names. On the same ${h.games} boards the named version scored ${h.namesVp.toFixed(2)} points on average and the numbered one ${h.numbersVp.toFixed(2)} (difference ${h.gap.toFixed(2)}, 95% range ${h.low.toFixed(2)} to ${h.high.toFixed(2)}). It won ${h.namesWins} of them with names and ${h.numbersWins} with numbers.`,
}
let t = readFileSync(`${root}README.md`, 'utf8')
for (const [k, v] of Object.entries(parts)) t = t.replace(new RegExp(`(<!-- ${k}:start -->)[\\s\\S]*?(<!-- ${k}:end -->)`), (_, a, b) => `${a}\n${v}\n${b}`)
if (process.argv.includes('--check')) { if (t !== readFileSync(`${root}README.md`, 'utf8')) { console.error('README.md does not match the data'); process.exit(1) } } else writeFileSync(`${root}README.md`, t)
