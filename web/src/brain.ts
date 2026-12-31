import type { Ask, Moment, Thought } from './brain.worker.ts'
export type { Moment, Thought }

const worker = new Worker(new URL('./brain.worker.ts', import.meta.url), { type: 'module' })
const open = new Map<number, { ok: (v: never) => void; no: (e: Error) => void; part?: (p: number) => void }>()
let next = 1
worker.onmessage = ({ data }: MessageEvent<{ id: number; ok?: unknown; part?: number; error?: string }>) => {
  const w = open.get(data.id)
  if (!w) return
  if (data.part !== undefined) return w.part?.(data.part)
  open.delete(data.id)
  if (data.error) w.no(new Error(data.error)); else w.ok(data.ok as never)
}
worker.onerror = (e) => { for (const w of open.values()) w.no(new Error(e.message || 'the model stopped')); open.clear() }

type Body = Ask extends infer T ? (T extends { id: number } ? Omit<T, 'id'> : never) : never
const ask = <T>(m: Body, part?: (p: number) => void) =>
  new Promise<T>((ok, no) => { const id = next++; open.set(id, { ok: ok as never, no, part }); worker.postMessage({ ...m, id }) })

let loading: Promise<true> | null = null
const watchers = new Set<(p: number) => void>()
export let loaded = 0
export const brain = {
  load(on?: (p: number) => void) {
    if (on) watchers.add(on)
    loading ??= ask<true>({ kind: 'load' }, (p) => { loaded = p; watchers.forEach((f) => f(p)) }).catch((e: Error) => { loading = null; throw e })
    return loading
  },
  game: (seed: string, actions: number[]) => ask<true>({ kind: 'game', seed, actions }),
  step: (action: number) => ask<true>({ kind: 'step', action }),
  think: () => ask<Thought>({ kind: 'think', limits: true }),
  review: (seed: string, actions: number[], part?: (p: number) => void) => ask<Moment[]>({ kind: 'review', seed, actions }, part),
}
