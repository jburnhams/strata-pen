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
    // With only 'dog' named, 'cat' keeps its own chance for both halves of the average.
    const own = Math.exp(2) / (Math.exp(2) + Math.exp(1) + 1)
    const [cat, dog] = combine(labels, Float32Array.of(2, 1, 0), { scores: { dog: Math.log(0.5) } })
    const dogJoined = Math.sqrt(0.5 * (own / Math.E))
    expect(cat!.chance / dog!.chance).toBeCloseTo(own / dogJoined)
  })

  test('lets the server change its mind', () => {
    const second = { cat: Math.log(0.05), dog: Math.log(0.9), 'animal migration': Math.log(0.05) }
    const guesses = combine(labels, Float32Array.of(2, 1, 0), { scores: second, share: 0.75 })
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

  test('fails what was waiting when it crashes, and starts again for the next drawing', async () => {
    const workers: InThreadWorker[] = []
    vi.stubGlobal(
      'Worker',
      class extends InThreadWorker {
        constructor() {
          super()
          workers.push(this)
        }
      },
    )
    const guesser = await loadGuesser()
    const image = new Uint8Array(SIZE * SIZE)
    workers[0]!.postMessage = () => {}
    const lost = guesser.score(image)
    await Promise.resolve()
    await Promise.resolve()
    workers[0]!.onerror?.()
    await expect(lost).rejects.toThrow('did not load')
    expect(await guesser.score(image)).toHaveLength(345)
    expect(workers).toHaveLength(2)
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
    ['grapes', 'some grapes'],
  ])('%s', (label, words) => expect(named(label)).toBe(words))
})

test('ranks every label when none is ruled out', () => {
  const model = { labels, convsPerPool: 1, weights: [] }
  expect(rank(model, Float32Array.of(1, 2, 3)).map(g => g.label)[0]).toBe('animal migration')
})
