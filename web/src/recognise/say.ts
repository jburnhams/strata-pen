// How the guessing game words a guess.
import type { Guess } from './model'

/** Below this the best guess is no better than a shrug. */
const WORTH_SAYING = 0.2

/** "a fish", "an apple", "an ice cream"; rain and lightning take "some". */
export function named(label: string): string {
  if (label === 'rain' || label === 'lightning') return `some ${label}`
  return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`
}

/** What to say about the guesses, best first: a question and the runners-up, or that it cannot tell yet. */
export function say(guesses: readonly Guess[]): { main: string; others: string | null } {
  const [best, ...others] = guesses
  if (!best || best.chance < WORTH_SAYING) return { main: "I don't know yet. Keep drawing.", others: null }
  return { main: `Is it ${named(best.label)}?`, others: `Or ${others.map(g => named(g.label)).join(', or ')}` }
}
