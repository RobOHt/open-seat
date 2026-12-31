import type { ReactNode } from 'react'
import { EDGE_NODES, HEX_XY, NODE_XY, PORT_NODES } from '../../lib/topology.ts'
import { RES, spot, way, type View } from '../../lib/view.ts'

export const SEATS = [
  { name: 'You', fill: '#e2452f', edge: '#7d1a0e' },
  { name: 'Blue', fill: '#2f63d8', edge: '#142f74' },
  { name: 'White', fill: '#fbf8ef', edge: '#5e5a4c' },
  { name: 'Plum', fill: '#7c3a9c', edge: '#3a1450' },
]
export const TILE = ['#c65a34', '#2f7a48', '#a5cf62', '#f1bf3f', '#8693a8', '#e6d3a1']
const DARK = ['#8f3a1d', '#1c5530', '#79a53d', '#c98f17', '#5c687c', '#c9b077']

/** One small drawing per resource, on a 24 by 24 field around the middle. */
export function Mark({ r }: { r: number }): ReactNode {
  if (r === 0) return <g stroke="#7a2c12" strokeWidth="1"><path d="M-10-1h9v6h-9zM1-1h9v6H1zM-5-8h10v6H-5z" fill="#e07b52" /></g>
  if (r === 1) return <g><path d="M-1.5 4h3v6h-3z" fill="#5b3a1c" /><path d="M0-11 8 1H4l5 6H-9l5-6h-4z" fill="#17512c" /><path d="M0-11 8 1H4l5 6H0z" fill="#0f3d20" /></g>
  if (r === 2) return <g><path d="M-4 5v5M4 5v5" stroke="#3b3a35" strokeWidth="2.2" strokeLinecap="round" /><path d="M-8 1a4 4 0 0 1 2-6 5 5 0 0 1 8-2 5 5 0 0 1 6 4 4 4 0 0 1-1 8H-5a4 4 0 0 1-3-4z" fill="#fffdf4" stroke="#b9b49e" /><path d="M6-4c4-1 6 1 5 4-1 2-5 2-6 0z" fill="#3b3a35" /></g>
  if (r === 3) return <g fill="none" stroke="#8a5c08" strokeWidth="1.6" strokeLinecap="round"><path d="M0 11V-9M-6 11C-6 4-7 0-9-5M6 11C6 4 7 0 9-5" /><path d="M0-9l-3 3M0-9l3 3M0-4l-3 3M0-4l3 3M-9-5l0 4M-9-5l4 2M9-5l0 4M9-5l-4 2M-7 1l-3 1M-7 1l3 0M7 1l3 1M7 1l-3 0" /></g>
  if (r === 4) return <g><path d="M-12 9-4-8l4 7 4-5 8 15z" fill="#5a667b" /><path d="M-4-8l4 7-3 4-2-3-4 3z" fill="#eef2f8" /><path d="M4-6l8 15H4z" fill="#454f61" /></g>
  return <g fill="none" stroke="#b0925a" strokeWidth="1.8" strokeLinecap="round"><path d="M-9-2c4-4 7 3 11-1s5-1 7 0M-9 5c4-4 7 3 11-1s5-1 7 0" /></g>
}

const S = 50
const at = (p: [number, number]) => [p[0] * S, p[1] * S] as [number, number]
const hexPath = (s: number) => [[0, -1], [0.866, -0.5], [0.866, 0.5], [0, 1], [-0.866, 0.5], [-0.866, -0.5]].map(([x, y]) => `${x! * s},${y! * s}`).join(' ')
const pips = (n: number) => 6 - Math.abs(7 - n)

export interface Pick { nodes?: number[]; edges?: number[]; hexes?: number[]; city?: boolean; on: (kind: 'node' | 'edge' | 'hex', i: number) => void }

function House({ seat, city }: { seat: number; city: boolean }) {
  const c = SEATS[seat]!
  return city
    ? <g stroke={c.edge} strokeWidth="1.8" strokeLinejoin="round"><path d="M-13 10V-4l6-7 6 7v2h13v12z" fill={c.fill} /><path d="M-9-1v4M4 3v4M8 3v4" strokeWidth="2.4" /></g>
    : <g stroke={c.edge} strokeWidth="1.8" strokeLinejoin="round"><path d="M-9 8V-2l9-8 9 8V8z" fill={c.fill} /><path d="M-2.5 8V2h5v6z" fill={c.edge} /></g>
}

export function Board({ v, pick, last, label }: { v: View; pick?: Pick; last?: { kind: 'node' | 'edge' | 'hex'; i: number } | null; label?: string }) {
  const tap = (kind: 'node' | 'edge' | 'hex', i: number, name: string) => ({
    role: 'button', tabIndex: 0, 'aria-label': name, onClick: () => pick!.on(kind, i),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick!.on(kind, i) } },
  })
  return (
    <svg className="board" viewBox="-268 -240 536 480" role="group" aria-label={label ?? 'The board'}>
      <g fill="#cfeef0" opacity=".16">{HEX_XY.map((p, h) => <polygon key={h} points={hexPath(S * 1.42)} transform={`translate(${at(p)})`} />)}</g>
      <g fill="#f3e3b3">{HEX_XY.map((p, h) => <polygon key={h} points={hexPath(S * 1.13)} transform={`translate(${at(p)})`} />)}</g>
      {PORT_NODES.map(([a, b], i) => {
        const [ax, ay] = at(NODE_XY[a]!), [bx, by] = at(NODE_XY[b]!), mx = (ax + bx) / 2, my = (ay + by) / 2
        const n: [number, number] = [-(by - ay), bx - ax], s = Math.sign(n[0] * mx + n[1] * my) || 1, l = Math.hypot(...n)
        const x = mx + (s * n[0] / l) * 29, y = my + (s * n[1] / l) * 29, t = v.board.port[i]!
        return (
          <g key={i} className="port"><title>{t === 5 ? 'Harbour, 3 of a kind for 1' : `Harbour, 2 ${RES[t]} for 1`}</title>
            <path d={`M${ax} ${ay}L${x} ${y}L${bx} ${by}`} stroke="#7a5a30" strokeWidth="4" fill="none" strokeLinecap="round" />
            <circle cx={x} cy={y} r="14.5" fill={t === 5 ? '#fffaf0' : TILE[t]} stroke="#7a5a30" strokeWidth="2.5" />
            {t === 5 ? <text x={x} y={y + 5} className="ratio">3:1</text> : <g transform={`translate(${x} ${y}) scale(.72)`}><Mark r={t} /></g>}
          </g>
        )
      })}
      {HEX_XY.map((p, h) => {
        const r = v.board.resource[h]!, n = v.board.number[h]!, [x, y] = at(p)
        return (
          <g key={h} transform={`translate(${x} ${y})`}>
            <polygon points={hexPath(S * 0.97)} fill={DARK[r]} /><polygon points={hexPath(S * 0.9)} fill={TILE[r]} />
            <g transform="translate(0 -21) scale(.95)"><Mark r={r} /></g>
            {n > 0 && <g transform="translate(0 13)" className={n === 6 || n === 8 ? 'num hot' : 'num'}><circle r="15" /><text y="4">{n}</text>
              {Array.from({ length: pips(n) }, (_, i) => <circle key={i} className="pip" r="1.5" cx={(i - (pips(n) - 1) / 2) * 4.2} cy="9.5" />)}</g>}
          </g>
        )
      })}
      {v.edges.map((o, e) => {
        if (o < 0) return null
        const [ax, ay] = at(NODE_XY[EDGE_NODES[e]![0]]!), [bx, by] = at(NODE_XY[EDGE_NODES[e]![1]]!), k = 0.2
        const d = `M${ax + (bx - ax) * k} ${ay + (by - ay) * k}L${bx - (bx - ax) * k} ${by - (by - ay) * k}`
        return <g key={e} strokeLinecap="round" className={last?.kind === 'edge' && last.i === e ? 'new' : ''}><path d={d} stroke={SEATS[o]!.edge} strokeWidth="11" /><path d={d} stroke={SEATS[o]!.fill} strokeWidth="7" /></g>
      })}
      {(() => { const [x, y] = at(HEX_XY[v.robber]!); return <g className="robber" style={{ transform: `translate(${x + 24}px,${y + 8}px)` }}><path d="M-9 13c0-7 3-9 4-13a6.500 6.500 0 1 1 10 0c1 4 4 6 4 13z" fill="#26242b" stroke="#fff" strokeWidth="1.6" /></g> })()}
      {v.nodes.map((n, i) => n.owner < 0 ? null : <g key={i} transform={`translate(${at(NODE_XY[i]!)})`} className={last?.kind === 'node' && last.i === i ? 'new' : ''}><House seat={n.owner} city={n.city} /></g>)}
      {pick?.hexes?.map((h) => <g key={h} transform={`translate(${at(HEX_XY[h]!)})`} className="spot" {...tap('hex', h, `Robber to ${v.board.number[h] || 'desert'} ${RES[v.board.resource[h]!] ?? ''}`)}><polygon points={hexPath(S * 0.86)} className="area" /></g>)}
      {pick?.edges?.map((e) => {
        const [ax, ay] = at(NODE_XY[EDGE_NODES[e]![0]]!), [bx, by] = at(NODE_XY[EDGE_NODES[e]![1]]!)
        return <g key={e} className="spot" {...tap('edge', e, way(v, e).replace(/^r/, 'R'))}><circle cx={(ax + bx) / 2} cy={(ay + by) / 2} r="19" className="hit" /><path d={`M${ax + (bx - ax) * 0.24} ${ay + (by - ay) * 0.24}L${bx - (bx - ax) * 0.24} ${by - (by - ay) * 0.24}`} className="way" /></g>
      })}
      {pick?.nodes?.map((n) => <g key={n} className="spot" transform={`translate(${at(NODE_XY[n]!)})`} {...tap('node', n, `${pick.city ? 'City' : 'Settlement'} at ${spot(v, n)}`)}><circle r="20" className="hit" /><circle r={pick.city ? 17 : 9} className="dot" /></g>)}
    </svg>
  )
}
export function MarkIcon({ r, size = 24 }: { r: number; size?: number }) {
  return <svg width={size} height={size} viewBox="-13 -13 26 26" aria-hidden="true"><Mark r={r} /></svg>
}
