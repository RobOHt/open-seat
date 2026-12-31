// Written by study/summary.py. Fitted on 500 games of four Good Settlers, tested on 500 others.
const X = [-9.6144, -4.0339, -2.279, -1.6879, -1.3321, -1.0694, -0.8471, -0.6306, -0.3969, -0.1041, 0.2284, 0.619, 1.3023, 2.7969, 7.7266, 12.2061]
const Y = [0.0, 0.0628, 0.1322, 0.1786, 0.2147, 0.2387, 0.2571, 0.2954, 0.3294, 0.3759, 0.4559, 0.5902, 0.7361, 0.9185, 0.9939, 1.0]
/** The value head as a chance of winning. */
export function chance(value: number): number {
  const z = 2 * Math.atanh(Math.max(-0.99999, Math.min(0.99999, value)))
  if (z <= X[0]!) return Y[0]!
  const i = X.findIndex((x) => x >= z)
  if (i < 0) return Y.at(-1)!
  return Y[i - 1]! + ((Y[i]! - Y[i - 1]!) * (z - X[i - 1]!)) / (X[i]! - X[i - 1]!)
}
