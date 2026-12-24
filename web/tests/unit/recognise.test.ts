import { describe, expect, test } from 'vite-plus/test'
import { characters, LINES as lines, read, written } from '../../src/recognise/letters'
import { logits, type PackedModel, rank, unpack } from '../../src/recognise/model'
import drawingSample from '../../src/recognise/models/drawings.sample.json'
import drawings from '../../src/recognise/models/drawings.json'
import letterSample from '../../src/recognise/models/letters.sample.json'
import letters from '../../src/recognise/models/letters.json'
import renderSample from '../../src/recognise/models/render.sample.json'
import { type Ink, render, SIZE } from '../../src/recognise/raster'
import { named, say } from '../../src/recognise/say'

/** A pen's line through the corners: a point every 4 units. */
function pen(...corners: [number, number][]): [number, number][] {
  return corners.slice(1).flatMap(([x, y], i) => {
    const [a, b] = corners[i]!
    const n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 4))
    return Array.from({ length: n + 1 }, (_, k): [number, number] => [a + ((x - a) * k) / n, b + ((y - b) * k) / n])
  })
}

/** Part of an ellipse, degrees anticlockwise on the screen (y down). */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number) {
  return pen(
    ...Array.from({ length: 41 }, (_, i): [number, number] => {
      const a = ((from + ((to - from) * i) / 40) * Math.PI) / 180
      return [cx + rx * Math.cos(a), cy - ry * Math.sin(a)]
    }),
  )
}

const capitalL = (x: number) => [pen([x, 60], [x, 260], [x + 90, 260])]
const capitalT = (x: number) => [pen([x + 60, 60], [x + 60, 260]), pen([x, 60], [x + 120, 60])]
const smallO = (x: number) => [arc(x + 45, 210, 45, 50, 90, 450)]
const smallX = (x: number) => [pen([x, 160], [x + 80, 260]), pen([x + 80, 160], [x, 260])]
const smallI = (x: number) => [pen([x, 160], [x, 260]), pen([x, 108], [x + 2, 114])]

describe('the network', () => {
  test.each([
    ['drawings', drawings, drawingSample],
    ['letters', letters, letterSample],
  ])('%s: the browser computes what training computed', (_, packed, sample) => {
    const out = logits(unpack(packed as PackedModel), sample.image, sample.extra)
    sample.logits.forEach((v, i) => expect(out[i]).toBeCloseTo(v, 2))
  })

  test('runs listed layers: strides, adds, averages and weights with one scale or several', () => {
    const bytes = (...values: number[]) => btoa(String.fromCharCode(...values.map(v => v & 0xff)))
    const model = unpack({
      labels: ['a', 'b'],
      size: 2,
      ops: [['save'], ['conv', 3, 1, 1, 0], ['add'], ['conv', 1, 1, 1, 0], ['mean'], ['dense']],
      weights: [
        // a 3×3 filter that only takes the pixel itself, negated, with no rectifying after
        { shape: [1, 1, 3, 3], scales: [1], data: bytes(0, 0, 0, 0, -3, 0, 0, 0, 0) },
        { shape: [1], scale: 1, data: bytes(0) },
        { shape: [1, 1, 1, 1], scales: [1], data: bytes(1) }, // and a 1×1 one that changes nothing
        { shape: [1], scale: 1, data: bytes(0) },
        { shape: [2, 1], scales: [1, 2], data: bytes(1, 1) },
        { shape: [2], scale: 1, data: bytes(0, 1) },
      ],
    })
    // Each pixel becomes itself less three times itself, and the mean of those is -2.
    expect([...logits(model, [255, 255, 255, 255])]).toEqual([-2, -3])
  })

  test('steps a 1×1 convolution that has a stride', () => {
    const bytes = (...values: number[]) => btoa(String.fromCharCode(...values))
    const model = unpack({
      labels: ['a'],
      size: 2,
      ops: [['conv', 1, 2, 1, 0], ['mean'], ['dense']],
      weights: [
        { shape: [1, 1, 1, 1], scales: [1], data: bytes(1) },
        { shape: [1], scale: 1, data: bytes(0) },
        { shape: [1, 1], scales: [1], data: bytes(1) },
        { shape: [1], scale: 1, data: bytes(0) },
      ],
    })
    // Only the first pixel is read.
    expect([...logits(model, [255, 0, 0, 0])]).toEqual([1])
  })

  test('ranks only the labels allowed, sharing the chances among them', () => {
    const model = unpack(letters as PackedModel)
    const guesses = rank(model, logits(model, new Uint8Array(SIZE * SIZE), [0, 0, 0, 0]), l => /\d/.test(l))
    expect(guesses).toHaveLength(10)
    expect(guesses.reduce((n, g) => n + g.chance, 0)).toBeCloseTo(1)
  })
})

describe('render', () => {
  test('draws what the training script draws', () => {
    const image = render(renderSample.ink)
    // A grey level of rounding between the two is allowed, no more.
    renderSample.image.forEach((v, i) => expect(Math.abs(image[i]! - v)).toBeLessThanOrEqual(1))
  })

  test('draws what the guesser was trained on, at its size', () => {
    const image = render(drawingSample.ink as Ink, drawings.size)
    drawingSample.image.forEach((v, i) => expect(Math.abs(image[i]! - v)).toBeLessThanOrEqual(1))
  })

  test('draws a tap as a dot in the middle', () => {
    expect(render([[[3, 3]]])[(SIZE / 2) * SIZE + SIZE / 2]).toBeGreaterThan(0)
  })

  test('fits the ink in the picture whatever its size or place', () => {
    const small: Ink = [pen([0, 0], [10, 10])]
    const large: Ink = [pen([500, 500], [900, 900])]
    expect(render(small)).toEqual(render(large))
    expect(Math.max(...render(small))).toBe(255)
  })
})

describe('characters', () => {
  test('gathers crossbars, dots and crossings, and parts letters that stand apart', () => {
    const ink = [...smallX(300), ...capitalT(0), ...smallI(200)]
    expect(characters(ink, 100).map(c => c.length)).toEqual([2, 2, 2])
  })

  test('leaves a tap far below a letter on its own', () => {
    expect(characters([...capitalL(0), pen([20, 390], [22, 392])], 100)).toHaveLength(2)
  })
})

describe('read', () => {
  const model = unpack(letters as PackedModel)
  const text = (ink: Ink, kind: 'letters' | 'numbers' = 'letters') => written(read(model, ink, { kind, lines }))

  test('reads printed letters in order', () => {
    expect(text([...capitalT(0), ...smallO(180), ...smallX(340)]).toLowerCase()).toBe('tox')
    expect(text(capitalL(0))).toBe('L')
  })

  test('keeps to numbers when a number was asked for', () => {
    expect(text(smallO(0), 'numbers')).toBe('0')
  })

  test('says it does not know a scribble', () => {
    const scribble = [pen([0, 200], [90, 100], [10, 110], [80, 240], [0, 150], [95, 170], [20, 250], [60, 90])]
    expect(text(scribble)).toBe('?')
  })
})

describe('say', () => {
  test('asks about the best guess and names the others', () => {
    const guesses = [
      { label: 'apple', chance: 0.7 },
      { label: 'lightning', chance: 0.2 },
      { label: 'fish', chance: 0.1 },
    ]
    expect(say(guesses)).toEqual({ main: 'Is it an apple?', others: 'Or some lightning, or a fish' })
    expect(named('lightning')).toBe('some lightning')
  })

  test('names no others when there are none', () => {
    expect(say([{ label: 'cat', chance: 0.9 }]).others).toBeNull()
  })

  test('does not guess when nothing is likely', () => {
    expect(say([{ label: 'cat', chance: 0.1 }]).others).toBeNull()
  })
})
