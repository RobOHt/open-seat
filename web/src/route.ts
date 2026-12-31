import { useEffect, useState } from 'react'
export type Route = { page: 'play' | 'chair' | 'roads' | 'inside' } | { page: 'game'; mine?: boolean; id?: string; from?: string; n?: number }
const read = (): Route => {
  const [p, a, b] = location.hash.replace(/^#\/?/, '').split('/')
  if (p === 'game') return a === 'mine' ? { page: 'game', mine: true } : b !== undefined ? { page: 'game', from: a!, n: Number(b) || 0 } : { page: 'game', id: a }
  return { page: p === 'chair' || p === 'roads' || p === 'inside' ? p : 'play' }
}
export const href = (r: Route) => '#/' + (r.page !== 'game' ? (r.page === 'play' ? '' : r.page) : r.mine ? 'game/mine' : r.from ? `game/${r.from}/${r.n}` : `game/${r.id}`)
export const go = (r: Route) => { location.hash = href(r) }
export function useRoute() {
  const [r, set] = useState(read)
  useEffect(() => { const f = () => { set(read()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
