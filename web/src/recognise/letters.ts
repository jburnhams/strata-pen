// Reading printed letters and numbers. It reports what was written: each character is read on its own from its
// shape and its place on the writing lines, with no dictionary, so a misspelling stays a misspelling.
//
// The lines give size and height, which tell c from C and p from P. Strokes are gathered into characters by
// where they are, so joined-up writing, or printed letters that touch, read as one unknown character.
import { type Model, rank, logits, type Guess } from './model'
import { bounds, type Box, type Ink, render } from './raster'

/** The writing lines in the ink's units: the baseline, and the height of a small letter above it. */
export type Lines = { base: number; unit: number }

/** The lines of the writing screen's 800×400 sheet. */
export const LINES: Lines = { base: 260, unit: 100 }

export type Read = {
  /** Which characters were allowed: a writing exercise knows whether it asked for letters or a number. */
  kind: 'letters' | 'numbers'
  lines: Lines
}

/** A character found in the ink: its best guesses, or `text: null` where the reader does not know. */
export type Character = { text: string | null; guesses: Guess[]; box: Box }

const SURE = 0.5

function touching(a: Ink[number], b: Ink[number], near: number): boolean {
  return a.some(([x = 0, y = 0]) => b.some(([u = 0, v = 0]) => Math.hypot(x - u, y - v) < near))
}

/** Whether two strokes are parts of one character. */
function together(a: Ink[number], b: Ink[number], unit: number): boolean {
  const [p, q] = [bounds([a]), bounds([b])]
  const tiny = (s: Box) => s.right - s.left < 0.25 * unit && s.bottom - s.top < 0.25 * unit
  const overlap = Math.min(p.right, q.right) - Math.max(p.left, q.left)
  // The dot of an i or j sits clear of its stem, a little to one side and not far above it.
  const apart = Math.max(p.top, q.top) - Math.min(p.bottom, q.bottom)
  if (tiny(p) || tiny(q)) return overlap > -0.25 * unit && apart < unit
  const narrow = Math.max(Math.min(p.right - p.left, q.right - q.left), 0.3 * unit)
  // Points are dense from a pen (every few units), so nearest points stand in for nearest lines.
  return overlap > 0.35 * narrow || touching(a, b, 0.12 * unit)
}

/** The strokes of each character, left to right, whatever order they were drawn in. */
export function characters(ink: Ink, unit: number): Ink[] {
  const strokes = ink.filter(s => s.length)
  const group = strokes.map((_, i) => i)
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)))
  for (let i = 0; i < strokes.length; i++)
    for (let j = i + 1; j < strokes.length; j++) if (together(strokes[i]!, strokes[j]!, unit)) group[root(j)] = root(i)
  const found = new Map<number, Ink[number][]>()
  strokes.forEach((stroke, i) => found.set(root(i), [...(found.get(root(i)) ?? []), stroke]))
  return [...found.values()].sort((a, b) => bounds(a).left - bounds(b).left)
}

/** Where ink sits on the lines, as the model was trained to take it. */
export function place(box: Box, { base, unit }: Lines): number[] {
  return [(box.top - base) / unit / 2, (box.bottom - base) / unit, (box.right - box.left) / unit / 2, (box.bottom - box.top) / unit / 2]
}

/** What was written, character by character. */
export function read(model: Model, ink: Ink, { kind, lines }: Read): Character[] {
  // The empty label is the model's "not a character".
  const allowed = (label: string) => label === '' || /\d/.test(label) === (kind === 'numbers')
  return characters(ink, lines.unit).map(strokes => {
    const box = bounds(strokes)
    const guesses = rank(model, logits(model, render(strokes), place(box, lines)), allowed)
    const best = guesses[0]!
    return {
      text: best.label && best.chance >= SURE ? best.label : null,
      guesses: guesses.filter(g => g.label).slice(0, 3),
      box,
    }
  })
}

/** The characters as a line of text, `?` for each one not known. */
export function written(found: readonly Character[]): string {
  return found.map(c => c.text ?? '?').join('')
}
