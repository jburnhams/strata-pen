// What the drawing might be. The browser answers after every line; once the pen has rested, the server is asked for
// its second opinion, and the two are joined. Without a server answer (off, still fetching, offline) the browser's
// stands.
import { useEffect, useMemo, useState } from 'react'
import { useLoad } from 'strata-react'
import { api } from '../api'
import { combine } from './combine'
import { type Guesser, loadGuesser } from './guesser'
import type { Guess } from './model'
import { type Ink, render } from './raster'

/** How long the pen rests before the server is asked. */
export const REST_MS = 600

export function useGuesser() {
  return useLoad({ queryKey: ['model', 'drawings'], queryFn: loadGuesser, staleTime: Infinity, gcTime: Infinity })
}

export function useGuesses(guesser: Guesser, ink: Ink): Guess[] | null {
  const [own, setOwn] = useState<{ ink: Ink; scores: Float32Array } | null>(null)
  const [second, setSecond] = useState<{ ink: Ink; scores: Record<string, number> } | null>(null)

  useEffect(() => {
    if (!ink.length) return
    let stale = false
    void guesser.score(render(ink)).then(scores => !stale && setOwn({ ink, scores }))
    const timer = setTimeout(() => {
      const strokes = ink.map(s => s.map(([x = 0, y = 0]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]))
      // A second opinion is a bonus: a server that is away or slow changes nothing.
      api.post('/api/guess', { json: { strokes } }).then(
        ({ scores }) => !stale && scores && setSecond({ ink, scores }),
        () => undefined,
      )
    }, REST_MS)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [guesser, ink])

  // The last guess stays up while the next line's is worked out, so the words do not flash.
  return useMemo(
    () => (ink.length && own ? combine(guesser.labels, own.scores, second?.ink === own.ink ? second.scores : null) : null),
    [guesser, ink, own, second],
  )
}
