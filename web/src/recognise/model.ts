// The networks tools/train_recognisers.py trains, run in plain TypeScript: 3×3 convolutions with ReLU, 2×2 max
// pooling after every one (letters) or every second one (drawings), then two dense layers. The larger is some
// forty million multiplications, so it needs no inference library or server.
import { SIZE } from './raster'

export type PackedModel = { labels: string[]; convsPerPool?: number; weights: { shape: number[]; scale: number; data: string }[] }
export type Model = { labels: string[]; convsPerPool: number; weights: { shape: number[]; values: Float32Array }[] }
export type Guess = { label: string; chance: number }

export function unpack(packed: PackedModel): Model {
  return {
    labels: packed.labels,
    convsPerPool: packed.convsPerPool ?? 1,
    weights: packed.weights.map(({ shape, scale, data }) => {
      const bytes = atob(data)
      const values = new Float32Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) values[i] = ((bytes.charCodeAt(i) << 24) >> 24) * scale
      return { shape, values }
    }),
  }
}

/** One convolution and ReLU over `inputs × side × side`. Zero pixels are most of a line drawing, and add nothing. */
function convolve(input: Float32Array, side: number, weights: Float32Array, bias: Float32Array) {
  const outputs = bias.length
  const inputs = weights.length / (9 * outputs)
  const out = new Float32Array(outputs * side * side)
  for (let o = 0; o < outputs; o++) {
    const full = out.subarray(o * side * side, (o + 1) * side * side)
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
    for (let at = 0; at < full.length; at++) if (full[at]! < 0) full[at] = 0
  }
  return out
}

/** The largest of each 2×2 square. */
function pool(input: Float32Array, side: number) {
  const half = side / 2
  const channels = input.length / (side * side)
  const out = new Float32Array(channels * half * half)
  for (let c = 0; c < channels; c++)
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++) {
        const at = c * side * side + 2 * y * side + 2 * x
        out[(c * half + y) * half + x] = Math.max(input[at]!, input[at + 1]!, input[at + side]!, input[at + side + 1]!)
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
  const layers = w.length / 2
  const convs = layers - 2 // the last two layers are dense
  let h: Float32Array = Float32Array.from(image, v => v / 255)
  let side = SIZE
  for (let k = 0; k < convs; k++) {
    h = convolve(h, side, w[k]!, w[layers + k]!)
    if ((k + 1) % model.convsPerPool === 0) {
      h = pool(h, side)
      side /= 2
    }
  }
  const joined = new Float32Array(h.length + extra.length)
  joined.set(h)
  joined.set(extra, h.length)
  const hidden = dense(joined, w[convs]!, w[layers + convs]!).map(v => Math.max(0, v))
  return dense(hidden, w[convs + 1]!, w[layers + convs + 1]!)
}

/** The likeliest labels among those `allowed`, best first, their chances sharing 1 among the allowed ones. */
export function rank(model: Model, scores: Float32Array, allowed: (label: string) => boolean = () => true): Guess[] {
  const kept = model.labels.map((label, i) => ({ label, score: scores[i]! })).filter(g => allowed(g.label))
  const top = Math.max(...kept.map(g => g.score))
  const total = kept.reduce((sum, g) => sum + Math.exp(g.score - top), 0)
  return kept.map(g => ({ label: g.label, chance: Math.exp(g.score - top) / total })).sort((a, b) => b.chance - a.chance)
}
