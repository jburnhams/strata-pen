import { afterEach, describe, expect, test, vi } from 'vite-plus/test'
import { combine } from '../../src/recognise/combine'
import { loadGuesser } from '../../src/recognise/guesser'
import { SIZE } from '../../src/recognise/raster'
import { named } from '../../src/recognise/say'

const labels = ['cat', 'dog', 'animal migration']

describe('combine', () => {
  test('keeps the browser alone without a second opinion, and never says what cannot be drawn', () => {
    const guesses = combine(labels, Float32Array.of(2, 1, 9), null)
    expect(guesses.map(g => g.label)).toEqual(['cat', 'dog'])
  })

  test('lets the server change its mind', () => {
    const second = { cat: Math.log(0.05), dog: Math.log(0.9), 'animal migration': Math.log(0.05) }
    const guesses = combine(labels, Float32Array.of(2, 1, 0), second)
    expect(guesses[0]!.label).toBe('dog')
    expect(guesses[0]!.chance + guesses[1]!.chance).toBeCloseTo(1)
  })
})

describe('the guesser', () => {
  test('knows the 345 things of Quick, Draw!', async () => {
    const guesser = await loadGuesser()
    expect(guesser.labels).toHaveLength(345)
    expect(await guesser.score(new Uint8Array(SIZE * SIZE))).toHaveLength(345)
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

/** A Worker that runs the real worker script's messages in this thread: the browser's part is the only stand-in. */
function threadless() {
  return class {
    onmessage: ((e: { data: unknown }) => void) | null = null
    onerror: (() => void) | null = null
    constructor() {
      const scope = globalThis as unknown as { postMessage: (a: unknown) => void; onmessage: (e: { data: unknown }) => void }
      vi.stubGlobal('postMessage', (data: unknown) => this.onmessage?.({ data }))
      vi.stubGlobal('onmessage', null)
      void import('../../src/recognise/worker')
      this.postMessage = data => scope.onmessage({ data })
    }
    postMessage: (data: unknown) => void
    terminate() {}
  }
}

describe('the guesser in a worker', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('scores what it is sent, as the page would itself', async () => {
    const image = new Uint8Array(SIZE * SIZE).fill(40)
    const here = await (await loadGuesser()).score(image)
    vi.stubGlobal('Worker', threadless())
    const guesser = await loadGuesser()
    expect(guesser.labels).toHaveLength(345)
    expect(await guesser.score(image)).toEqual(here)
  })
})
