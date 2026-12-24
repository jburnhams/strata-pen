// The guesser's side of guesser.ts. The weights are part of the worker's own file, fetched when the guessing screen
// first opens; if that fails the page hears `onerror`.
import type { Answer, Ask } from './guesser'
import { logits, type PackedModel, unpack } from './model'
import packed from './models/drawings.json'

export type Scope = {
  postMessage: (answer: Answer) => void
  onmessage: ((e: { data: Ask }) => void) | null
}

export function start(scope: Scope) {
  const model = unpack(packed as PackedModel)
  scope.onmessage = ({ data }) => scope.postMessage({ id: data.id, scores: logits(model, data.image) })
  scope.postMessage({ id: 0, labels: model.labels, size: model.size })
}

if ('WorkerGlobalScope' in globalThis) start(globalThis as unknown as Scope)
