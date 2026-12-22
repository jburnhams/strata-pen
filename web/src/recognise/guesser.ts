// The drawing guesser runs in a worker (worker.ts): its arithmetic takes a few tens of milliseconds, which on the
// page's own thread would hold up the start of the next line.
export type Guesser = { labels: string[]; score(image: Uint8Array): Promise<Float32Array> }

export type Ask = { id: number; image: Uint8Array }
export type Answer = { id: number; labels: string[] } | { id: number; scores: Float32Array }

export function loadGuesser(): Promise<Guesser> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, (scores: Float32Array) => void>()
  let next = 0
  return new Promise((ready, broken) => {
    worker.onerror = () => {
      worker.terminate()
      broken(new Error('The guessing model did not load.'))
    }
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('scores' in data) {
        waiting.get(data.id)?.(data.scores)
        waiting.delete(data.id)
        return
      }
      ready({
        labels: data.labels,
        score: image =>
          new Promise(done => {
            waiting.set(++next, done)
            worker.postMessage({ id: next, image } satisfies Ask)
          }),
      })
    }
  })
}
