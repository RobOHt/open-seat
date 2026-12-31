// Host side of engine/seat.cpp. The same file runs in the browser, in the Worker and in Node.
export const FIELDS = [
  'node', 'edge', 'robber_hex', 'dice_roll', 'turn_count', 'phase', 'flag', 'start_player', 'player_resources', 'player_dev',
  'player_dev_bought_this_turn', 'player_vp', 'player_ports', 'player_knights_played', 'player_road_length',
  'player_settlement_count', 'player_city_count', 'player_road_count', 'longest_road_owner', 'largest_army_owner',
  'dev_card_played', 'current_player', 'discarding_player', 'free_roads_remaining', 'player_handsize', 'player_total_dev',
  'player_vp_without_dev', 'player_discard_remaining', 'bank', 'dev_deck', 'trade_give', 'trade_want', 'trade_response',
  'trade_proposer', 'action_mask', 'road_node_member',
] as const
export type Field = (typeof FIELDS)[number]
export const ACTIONS = 286

type Exports = {
  memory: WebAssembly.Memory
  _initialize(): void
  seat_params(): number
  seat_param_name(i: number): number
  seat_param_size(i: number): number
  seat_param_ptr(i: number): number
  seat_ready(): void
  seat_reset(slot: number, lo: number, hi: number): void
  seat_copy(from: number, to: number): void
  seat_state(slot: number): number
  seat_board(slot: number): number
  seat_state_size(): number
  seat_actor(slot: number): number
  seat_done(slot: number): number
  seat_legal(slot: number, a: number): number
  seat_refresh(slot: number): void
  seat_step(slot: number, a: number): number
  seat_think(slot: number, limits: number): number
  seat_logits(): number
  seat_value(): number
  seat_offset(i: number): number
}

/** A seed is 16 hex digits (64 bits). */
export function seedParts(seed: string): [number, number] {
  if (!/^[0-9a-f]{16}$/.test(seed)) throw new Error(`bad seed ${seed}`)
  return [parseInt(seed.slice(8), 16) >>> 0, parseInt(seed.slice(0, 8), 16) >>> 0]
}
export const seedOf = (n: number) => n.toString(16).padStart(16, '0')

export class Engine {
  readonly x: Exports
  private readonly off = {} as Record<Field, number>
  ready = false

  constructor(module: WebAssembly.Module) {
    this.x = new WebAssembly.Instance(module, {}).exports as unknown as Exports
    this.x._initialize()
    FIELDS.forEach((f, i) => { this.off[f] = this.x.seat_offset(i) })
  }

  /** Loads the released model.safetensors as it is. */
  loadWeights(file: ArrayBuffer) {
    const n = Number(new DataView(file).getBigUint64(0, true))
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, n))) as Record<string, { dtype: string; data_offsets: [number, number] }>
    for (let i = 0; i < this.x.seat_params(); i++) {
      const name = this.text(this.x.seat_param_name(i))
      const t = head[name]
      if (!t || t.dtype !== 'F32') throw new Error(`weights: ${name} is missing`)
      const [a, b] = t.data_offsets
      if (b - a !== 4 * this.x.seat_param_size(i)) throw new Error(`weights: ${name} has the wrong size`)
      new Uint8Array(this.x.memory.buffer, this.x.seat_param_ptr(i), b - a).set(new Uint8Array(file, 8 + n + a, b - a))
    }
    this.x.seat_ready()
    this.ready = true
  }

  private text(p: number) {
    const m = new Uint8Array(this.x.memory.buffer)
    let e = p
    while (m[e]) e++
    return new TextDecoder().decode(m.subarray(p, e))
  }

  reset(seed: string, slot = 0) { const [lo, hi] = seedParts(seed); this.x.seat_reset(slot, lo, hi) }
  copy(from: number, to: number) { this.x.seat_copy(from, to) }
  actor(slot = 0) { return this.x.seat_actor(slot) }
  done(slot = 0) { return this.x.seat_done(slot) === 1 }
  legal(a: number, slot = 0) { return this.x.seat_legal(slot, a) === 1 }
  legalActions(slot = 0) { const out: number[] = []; for (let a = 0; a < ACTIONS; a++) if (this.legal(a, slot)) out.push(a); return out }
  step(a: number, slot = 0) { if (!Number.isInteger(a) || this.x.seat_step(slot, a) !== 1) throw new Error(`illegal action ${a}`) }
  think(limits: boolean, slot = 0) { return this.x.seat_think(slot, limits ? 1 : 0) }
  logits() { return new Float32Array(this.x.memory.buffer, this.x.seat_logits(), ACTIONS).slice() }
  value() { return this.x.seat_value() }

  state(slot = 0) { return new Uint8Array(this.x.memory.buffer, this.x.seat_state(slot), this.x.seat_state_size()) }
  get(f: Field, n: number, slot = 0): number[] { const s = this.state(slot), o = this.off[f]; return Array.from(s.subarray(o, o + n)) }
  one(f: Field, slot = 0) { return this.state(slot)[this.off[f]] }
  turn(slot = 0) { return this.one('turn_count', slot) | (this.state(slot)[this.off.turn_count + 1] << 8) }
  set(f: Field, values: ArrayLike<number>, at = 0, slot = 0) { this.state(slot).set(values, this.off[f] + at) }
  board(slot = 0) {
    const b = Array.from(new Uint8Array(this.x.memory.buffer, this.x.seat_board(slot), 47))
    return { resource: b.slice(0, 19), number: b.slice(19, 38), port: b.slice(38, 47) }
  }
}
