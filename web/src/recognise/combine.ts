// The browser's own scores and, when the server gave one, its second opinion: the chances are averaged in logs
// (a geometric mean), the server's counting for `share` of it, so a thing has to seem likely to both to stay likely.
import { type Guess, rank } from './model'

/** Quick, Draw! categories that are not things a child can be told they drew. */
const UNSAYABLE = new Set(['animal migration', 'camouflage'])

export const sayable = (label: string) => !UNSAYABLE.has(label)

export type Second = { scores: Record<string, number>; share?: number }

export function combine(labels: string[], scores: Float32Array, second: Second | null): Guess[] {
  let joined = scores
  if (second) {
    const top = Math.max(...scores)
    const total = top + Math.log(scores.reduce((sum, v) => sum + Math.exp(v - top), 0))
    const { scores: theirs, share = 0.5 } = second
    joined = Float32Array.from(scores, (v, i) => (1 - share) * (v - total) + share * (theirs[labels[i]!] ?? v - total))
  }
  return rank({ labels }, joined, sayable)
}
