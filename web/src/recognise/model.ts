// The networks tools/train_recognisers.py (letters) and tools/train_guesser.py (drawings) train, run in plain
// TypeScript, so there is no inference library or server. The letter reader is plain 3×3 convolutions with max pooling
// and two dense layers. The guesser lists its layers (`ops`): it is built from depthwise-separable blocks, which get
// more from each multiplication. Both are tens of millions of multiplications.
import { SIZE } from './raster'

/** `conv` kernel, stride, groups, relu; `save` remembers the layer for a later `add`; `mean` averages each channel. */
export type Op = readonly (string | number)[]
/** Weights as signed bytes, with one scale for the tensor or one for each output (`scales`). */
export type Packed = { shape: number[]; scale?: number; scales?: number[]; data: string }
export type PackedModel = { labels: string[]; size?: number; ops?: Op[]; weights: Packed[] }
export type Model = {
  labels: string[]
  size: number
  ops: Op[] | null
  weights: { shape: number[]; values: Float32Array }[]
}
export type Guess = { label: string; chance: number }

export function unpack(packed: PackedModel): Model {
  return {
    labels: packed.labels,
    size: packed.size ?? SIZE,
    ops: packed.ops ?? null,
    weights: packed.weights.map(({ shape, scale = 1, scales, data }) => {
      const bytes = atob(data)
      const values = new Float32Array(bytes.length)
      const each = scales ? bytes.length / scales.length : bytes.length
      for (let i = 0; i < bytes.length; i++)
        values[i] = ((bytes.charCodeAt(i) << 24) >> 24) * (scales ? scales[Math.floor(i / each)]! : scale)
      return { shape, values }
    }),
  }
}

/**
 * One convolution over `inputs × side × side`, keeping the size (divided by `stride`, padded as for an odd kernel).
 * With `groups`, each group of inputs feeds only its own group of outputs (depthwise when both equal). Zero pixels are
 * most of a line drawing, and add nothing.
 */
function convolve(
  input: Float32Array,
  side: number,
  weights: Float32Array,
  bias: Float32Array,
  { kernel = 3, stride = 1, groups = 1, relu = true } = {},
) {
  const outputs = bias.length
  const area = kernel * kernel
  const inputs = weights.length / (area * outputs) // for each group
  const pad = (kernel - 1) / 2
  const small = Math.ceil(side / stride)
  const out = new Float32Array(outputs * small * small)
  for (let o = 0; o < outputs; o++) {
    const full = out.subarray(o * small * small, (o + 1) * small * small)
    full.fill(bias[o]!)
    const first = Math.floor(o / (outputs / groups)) * inputs
    for (let i = 0; i < inputs; i++) {
      const base = (first + i) * side * side
      for (let ky = -pad; ky <= pad; ky++)
        for (let kx = -pad; kx <= pad; kx++) {
          const w = weights[(o * inputs + i) * area + (ky + pad) * kernel + kx + pad]!
          const y0 = Math.max(0, Math.ceil(-ky / stride))
          const y1 = Math.min(small - 1, Math.floor((side - 1 - ky) / stride))
          const x0 = Math.max(0, Math.ceil(-kx / stride))
          const x1 = Math.min(small - 1, Math.floor((side - 1 - kx) / stride))
          for (let y = y0; y <= y1; y++) {
            const row = base + (y * stride + ky) * side + kx
            for (let x = x0; x <= x1; x++) full[y * small + x]! += w * input[row + x * stride]!
          }
        }
    }
    if (relu) for (let at = 0; at < full.length; at++) if (full[at]! < 0) full[at] = 0
  }
  return out
}

/**
 * `convolve` with a 1×1 kernel: each output mixes all the inputs, pixel by pixel. Most of the arithmetic of a model
 * with `ops` is here, so four inputs are taken at a time, which is about twice as fast.
 */
function mix(input: Float32Array, area: number, weights: Float32Array, bias: Float32Array, relu: boolean) {
  const outputs = bias.length
  const inputs = input.length / area
  const out = new Float32Array(outputs * area)
  for (let o = 0; o < outputs; o++) {
    const full = out.subarray(o * area, (o + 1) * area)
    full.fill(bias[o]!)
    const row = o * inputs
    let i = 0
    for (; i + 3 < inputs; i += 4) {
      const [a, b, c, d] = [weights[row + i]!, weights[row + i + 1]!, weights[row + i + 2]!, weights[row + i + 3]!]
      const from = i * area
      for (let x = 0; x < area; x++)
        full[x]! += a * input[from + x]! + b * input[from + area + x]! + c * input[from + 2 * area + x]! + d * input[from + 3 * area + x]!
    }
    for (; i < inputs; i++) for (let x = 0; x < area; x++) full[x]! += weights[row + i]! * input[i * area + x]!
    if (relu) for (let x = 0; x < area; x++) if (full[x]! < 0) full[x] = 0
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
  if (model.ops) return run(model, model.ops, image)
  const w = model.weights.map(t => t.values)
  const layers = w.length / 2
  const convs = layers - 2 // the last two layers are dense
  let h: Float32Array = Float32Array.from(image, v => v / 255)
  let side = SIZE
  for (let k = 0; k < convs; k++) {
    h = convolve(h, side, w[k]!, w[layers + k]!)
    h = pool(h, side)
    side /= 2
  }
  const joined = new Float32Array(h.length + extra.length)
  joined.set(h)
  joined.set(extra, h.length)
  const hidden = dense(joined, w[convs]!, w[layers + convs]!).map(v => Math.max(0, v))
  return dense(hidden, w[convs + 1]!, w[layers + convs + 1]!)
}

/** A model that lists its layers; each `conv` and `dense` takes the next weights and then their biases. */
function run(model: Model, ops: Op[], image: ArrayLike<number>): Float32Array {
  let h: Float32Array = Float32Array.from(image, v => v / 255)
  let side = model.size
  let saved: Float32Array = h
  let next = 0
  for (const [name, ...args] of ops) {
    if (name === 'conv') {
      const [kernel, stride, groups, relu] = args as number[]
      const w = model.weights[next]!.values
      const b = model.weights[next + 1]!.values
      h =
        kernel === 1 && groups === 1 && stride === 1
          ? mix(h, side * side, w, b, relu === 1)
          : convolve(h, side, w, b, { kernel, stride, groups, relu: relu === 1 })
      side = Math.ceil(side / stride!)
      next += 2
    } else if (name === 'save') saved = h
    else if (name === 'add') h = h.map((v, i) => v + saved[i]!)
    else if (name === 'mean') {
      const area = side * side
      const from = h
      h = Float32Array.from(
        { length: from.length / area },
        (_, c) => from.subarray(c * area, (c + 1) * area).reduce((a, b) => a + b, 0) / area,
      )
      side = 1
    } else {
      h = dense(h, model.weights[next]!.values, model.weights[next + 1]!.values)
      next += 2
    }
  }
  return h
}

/** The likeliest labels among those `allowed`, best first, their chances sharing 1 among the allowed ones. */
export function rank(model: Pick<Model, 'labels'>, scores: Float32Array, allowed: (label: string) => boolean = () => true): Guess[] {
  const kept = model.labels.map((label, i) => ({ label, score: scores[i]! })).filter(g => allowed(g.label))
  const top = Math.max(...kept.map(g => g.score))
  const total = kept.reduce((sum, g) => sum + Math.exp(g.score - top), 0)
  return kept.map(g => ({ label: g.label, chance: Math.exp(g.score - top) / total })).sort((a, b) => b.chance - a.chance)
}
