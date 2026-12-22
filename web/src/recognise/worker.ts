import { type Answer, type Ask, loadModel } from './guesser'
import { logits } from './model'

const send = (answer: Answer) => postMessage(answer)
const model = loadModel()
model.then(
  m => send({ id: 0, labels: m.labels }),
  (e: unknown) => send({ id: 0, error: String(e) }),
)
onmessage = async ({ data }: MessageEvent<Ask>) => send({ id: data.id, scores: logits(await model, data.image) })
