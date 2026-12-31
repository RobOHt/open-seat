import { readFileSync } from 'node:fs'
import { Engine } from '../lib/engine.ts'
export const root = new URL('..', import.meta.url).pathname
export function load(version: 'fixed' | 'released' = 'fixed', weights = true): Engine {
  const e = new Engine(new WebAssembly.Module(readFileSync(`${root}web/public/engine/seat-${version}.wasm`)))
  if (weights) { const w = readFileSync(`${root}weights/model.safetensors`); e.loadWeights(w.buffer.slice(w.byteOffset, w.byteOffset + w.length) as ArrayBuffer) }
  return e
}
