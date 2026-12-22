// The drawing guesser runs in a worker: its arithmetic takes a few tens of milliseconds, which on the page's own
// thread would hold up the start of the next line. Where there are no workers (the unit tests) it runs here.
import { logits, type Model, type PackedModel, unpack } from './model'

export type Guesser = { labels: string[]; score(image: Uint8Array): Promise<Float32Array> }

export type Ask = { id: number; image: Uint8Array }
export type Answer = { id: number; labels: string[] } | { id: number; scores: Float32Array } | { id: number; error: string }

export async function loadModel(): Promise<Model> {
  return unpack((await import('./models/drawings.json')).default as PackedModel)
}

function inWorker(): Promise<Guesser> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { done: (scores: Float32Array) => void; failed: (e: Error) => void }>()
  let next = 0
  return new Promise((ready, broken) => {
    worker.onerror = () => {
      worker.terminate()
      broken(new Error('The guessing model did not load.'))
    }
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('labels' in data) {
        ready({
          labels: data.labels,
          score: image =>
            new Promise((done, failed) => {
              waiting.set(++next, { done, failed })
              worker.postMessage({ id: next, image } satisfies Ask)
            }),
        })
        return
      }
      if ('error' in data) {
        if (data.id === 0) broken(new Error(data.error))
        waiting.get(data.id)?.failed(new Error(data.error))
      } else waiting.get(data.id)?.done(data.scores)
      waiting.delete(data.id)
    }
  })
}

export async function loadGuesser(): Promise<Guesser> {
  if (typeof Worker !== 'undefined') return inWorker()
  const model = await loadModel()
  return { labels: model.labels, score: image => Promise.resolve(logits(model, image)) }
}
