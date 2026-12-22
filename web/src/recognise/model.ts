// The network tools/train_recognisers.py trains, run in plain TypeScript: three 3×3 convolutions (each with
// ReLU and 2×2 max pooling), then two dense layers. It is a few million multiplications, a few milliseconds,
// so it needs no inference library, worker or server, and a child's drawing never leaves the device.
import { SIZE } from './raster'

export type PackedModel = { labels: string[]; weights: { shape: number[]; scale: number; data: string }[] }
export type Model = { labels: string[]; weights: { shape: number[]; values: Float32Array }[] }
export type Guess = { label: string; chance: number }

export function unpack(packed: PackedModel): Model {
  return {
    labels: packed.labels,
    weights: packed.weights.map(({ shape, scale, data }) => {
      const bytes = atob(data)
      const values = new Float32Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) values[i] = ((bytes.charCodeAt(i) << 24) >> 24) * scale
      return { shape, values }
    }),
  }
}

/** One convolution, ReLU and pool over `channels × side × side`. */
function block(input: Float32Array, side: number, weights: Float32Array, bias: Float32Array, inputs: number) {
  const outputs = bias.length
  const half = side / 2
  const out = new Float32Array(outputs * half * half)
  const full = new Float32Array(side * side)
  for (let o = 0; o < outputs; o++) {
    full.fill(bias[o]!)
    for (let i = 0; i < inputs; i++) {
      const base = i * side * side
      for (let ky = -1; ky <= 1; ky++)
        for (let kx = -1; kx <= 1; kx++) {
          const w = weights[(o * inputs + i) * 9 + (ky + 1) * 3 + kx + 1]!
          for (let y = Math.max(0, -ky); y < side - Math.max(0, ky); y++)
            for (let x = Math.max(0, -kx); x < side - Math.max(0, kx); x++)
              full[y * side + x]! += w * input[base + (y + ky) * side + x + kx]!
        }
    }
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++) {
        const at = 2 * y * side + 2 * x
        out[(o * half + y) * half + x] = Math.max(0, full[at]!, full[at + 1]!, full[at + side]!, full[at + side + 1]!)
      }
  }
  return out
}

function dense(input: Float32Array, weights: Float32Array, bias: Float32Array): Float32Array {
  const out = Float32Array.from(bias)
  for (let o = 0; o < out.length; o++) {
    let sum = 0
    for (let i = 0; i < input.length; i++) sum += weights[o * input.length + i]! * input[i]!
    out[o]! += sum
  }
  return out
}

/** The network's raw score for each label. `extra` is what the picture does not say (a letter's place on the lines). */
export function logits(model: Model, image: ArrayLike<number>, extra: readonly number[] = []): Float32Array {
  const w = model.weights.map(t => t.values)
  let h: Float32Array = Float32Array.from(image, v => v / 255)
  h = block(h, SIZE, w[0]!, w[5]!, 1)
  h = block(h, SIZE / 2, w[1]!, w[6]!, 16)
  h = block(h, SIZE / 4, w[2]!, w[7]!, 32)
  const joined = new Float32Array(h.length + extra.length)
  joined.set(h)
  joined.set(extra, h.length)
  const hidden = dense(joined, w[3]!, w[8]!).map(v => Math.max(0, v))
  return dense(hidden, w[4]!, w[9]!)
}

/** The likeliest labels among those `allowed`, best first, their chances sharing 1 among the allowed ones. */
export function rank(model: Model, scores: Float32Array, allowed: (label: string) => boolean = () => true): Guess[] {
  const kept = model.labels.map((label, i) => ({ label, score: scores[i]! })).filter(g => allowed(g.label))
  const top = Math.max(...kept.map(g => g.score))
  const total = kept.reduce((sum, g) => sum + Math.exp(g.score - top), 0)
  return kept.map(g => ({ label: g.label, chance: Math.exp(g.score - top) / total })).sort((a, b) => b.chance - a.chance)
}
