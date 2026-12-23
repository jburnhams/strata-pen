// jsdom and Node have no Worker. This one runs the real worker code in the test's own thread: only the browser's
// part, carrying messages across, is stood in for.
import type { Answer, Ask } from '../../src/recognise/guesser'
import { type Scope, start } from '../../src/recognise/worker'

export class InThreadWorker {
  onmessage: ((e: { data: Answer }) => void) | null = null
  onerror: (() => void) | null = null
  private scope: Scope = {
    postMessage: data => queueMicrotask(() => this.onmessage?.({ data })),
    onmessage: null,
  }

  constructor() {
    queueMicrotask(() => start(this.scope))
  }

  postMessage(data: Ask) {
    this.scope.onmessage?.({ data })
  }

  terminate() {}
}
