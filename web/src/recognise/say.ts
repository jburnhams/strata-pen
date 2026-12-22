// How the guessing game words a guess.
import type { Guess } from './model'

/** Below this the best guess is no better than a shrug. */
const WORTH_SAYING = 0.2

/** Things English does not count one by one. */
const SOME = new Set(['grass', 'lightning', 'rain'])
/** Names that are already plural, or a pair. */
const PLURAL = new Set([
  'binoculars',
  'drums',
  'eyeglasses',
  'flip flops',
  'grapes',
  'headphones',
  'matches',
  'pants',
  'peas',
  'pliers',
  'rollerskates',
  'scissors',
  'shorts',
  'stairs',
  'stitches',
])
/** Names that are not of "a" kind of thing. */
const AS_IS: Record<string, string> = {
  'The Eiffel Tower': 'the Eiffel Tower',
  'The Great Wall of China': 'the Great Wall of China',
  'The Mona Lisa': 'the Mona Lisa',
  underwear: 'some underwear',
}

/** "a fish", "an apple", "some scissors". */
export function named(label: string): string {
  if (AS_IS[label]) return AS_IS[label]
  if (SOME.has(label) || PLURAL.has(label)) return `some ${label}`
  return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`
}

/** What to say about the guesses, best first: a question and the runners-up, or that it cannot tell yet. */
export function say(guesses: readonly Guess[]): { main: string; others: string | null } {
  const [best, ...others] = guesses
  if (!best || best.chance < WORTH_SAYING) return { main: "I don't know yet. Keep drawing.", others: null }
  return { main: `Is it ${named(best.label)}?`, others: others.length ? `Or ${others.map(g => named(g.label)).join(', or ')}` : null }
}
