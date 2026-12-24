// The drawing guesser runs in a worker (worker.ts): its arithmetic takes a few tens of milliseconds, which on the
// page's own thread would hold up the start of the next line.
/** `size` is the side of the picture the model reads. */
export type Guesser = { labels: string[]; size: number; score(image: Uint8Array): Promise<Float32Array> }

export type Ask = { id: number; image: Uint8Array }
export type Answer = { id: number; labels: string[]; size: number } | { id: number; scores: Float32Array }

type Waiting = { done: (scores: Float32Array) => void; failed: (error: Error) => void }
type Live = { labels: string[]; size: number; score: Guesser['score'] }

function spawn(dead: () => void): Promise<Live> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, Waiting>()
  let next = 0
  return new Promise((ready, broken) => {
    worker.onerror = () => {
      worker.terminate()
      const error = new Error('The guessing model did not load.')
      for (const w of waiting.values()) w.failed(error)
      waiting.clear()
      dead()
      broken(error)
    }
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('scores' in data) {
        waiting.get(data.id)?.done(data.scores)
        waiting.delete(data.id)
        return
      }
      ready({
        labels: data.labels,
        size: data.size,
        score: image =>
          new Promise((done, failed) => {
            waiting.set(++next, { done, failed })
            worker.postMessage({ id: next, image } satisfies Ask)
          }),
      })
    }
  })
}

export async function loadGuesser(): Promise<Guesser> {
  let live: Promise<Live> | null = null
  // A worker that dies is replaced at the next drawing, so one crash does not end the guessing.
  const start = () => (live ??= spawn(() => (live = null)))
  const { labels, size } = await start()
  return { labels, size, score: async image => (await start()).score(image) }
}
