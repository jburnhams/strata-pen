import { afterEach, describe, expect, test, vi } from 'vite-plus/test'
import { combine } from '../../src/recognise/combine'
import { type Answer, loadGuesser } from '../../src/recognise/guesser'
import { logits, type PackedModel, rank, unpack } from '../../src/recognise/model'
import drawings from '../../src/recognise/models/drawings.json'
import { SIZE } from '../../src/recognise/raster'
import { named } from '../../src/recognise/say'
import { InThreadWorker } from '../utils/worker'

const labels = ['cat', 'dog', 'animal migration']

describe('combine', () => {
  test('keeps the browser alone without a second opinion, and never says what cannot be drawn', () => {
    const guesses = combine(labels, Float32Array.of(2, 1, 9), null)
    expect(guesses.map(g => g.label)).toEqual(['cat', 'dog'])
  })

  test("keeps the browser's own chance for a thing the server does not name", () => {
    expect(combine(labels, Float32Array.of(2, 1, 0), { cat: 0 })[0]!.label).toBe('cat')
  })

  test('lets the server change its mind', () => {
    const second = { cat: Math.log(0.05), dog: Math.log(0.9), 'animal migration': Math.log(0.05) }
    const guesses = combine(labels, Float32Array.of(2, 1, 0), second)
    expect(guesses[0]!.label).toBe('dog')
    expect(guesses[0]!.chance + guesses[1]!.chance).toBeCloseTo(1)
  })
})

describe('the guesser', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('knows the 345 things of Quick, Draw!, and scores what it is sent as the page would itself', async () => {
    vi.stubGlobal('Worker', InThreadWorker)
    const guesser = await loadGuesser()
    expect(guesser.labels).toHaveLength(345)
    const image = new Uint8Array(SIZE * SIZE).fill(40)
    expect(await guesser.score(image)).toEqual(logits(unpack(drawings as PackedModel), image))
  })

  test('starts by itself inside a worker', async () => {
    const posted: Answer[] = []
    vi.stubGlobal('WorkerGlobalScope', class {})
    vi.stubGlobal('postMessage', (a: Answer) => posted.push(a))
    vi.stubGlobal('onmessage', null)
    vi.resetModules()
    await import('../../src/recognise/worker')
    expect(posted).toMatchObject([{ id: 0 }])
  })

  test('is reported when it cannot start', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        onerror: (() => void) | null = null
        constructor() {
          queueMicrotask(() => this.onerror?.())
        }
        terminate() {}
      },
    )
    await expect(loadGuesser()).rejects.toThrow('did not load')
  })
})

describe('named', () => {
  test.each([
    ['scissors', 'some scissors'],
    ['The Eiffel Tower', 'the Eiffel Tower'],
    ['underwear', 'some underwear'],
    ['owl', 'an owl'],
  ])('%s', (label, words) => expect(named(label)).toBe(words))
})

test('ranks every label when none is ruled out', () => {
  const model = { labels, convsPerPool: 1, weights: [] }
  expect(rank(model, Float32Array.of(1, 2, 3)).map(g => g.label)[0]).toBe('animal migration')
})
