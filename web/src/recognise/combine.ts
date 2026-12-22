// The browser's own scores and, when the server gave one, its second opinion: the chances are averaged in logs
// (a geometric mean), so a thing has to seem likely to both to stay likely.
import { type Guess, rank } from './model'

/** Quick, Draw! categories that are not things a child can be told they drew. */
const UNSAYABLE = new Set(['animal migration', 'camouflage'])

export const sayable = (label: string) => !UNSAYABLE.has(label)

export function combine(labels: string[], scores: Float32Array, second: Record<string, number> | null): Guess[] {
  let joined = scores
  if (second) {
    const top = Math.max(...scores)
    const total = top + Math.log(scores.reduce((sum, v) => sum + Math.exp(v - top), 0))
    joined = Float32Array.from(scores, (v, i) => (v - total + (second[labels[i]!] ?? v - total)) / 2)
  }
  return rank({ labels, convsPerPool: 1, weights: [] }, joined, sayable)
}
