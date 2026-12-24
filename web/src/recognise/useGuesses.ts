// What the drawing might be. The browser answers after every line; once the pen has rested, the server is asked for
// its second opinion, and the two are joined. Without a server answer (off, still fetching, offline) the browser's
// stands.
import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLoad } from 'strata-react'
import { api, keys } from '../api'
import { combine, type Second } from './combine'
import { type Guesser, loadGuesser } from './guesser'
import type { Guess } from './model'
import { type Ink, render } from './raster'

/** How long the pen rests before the server is asked. */
export const REST_MS = 600

export function useGuesser() {
  return useLoad({ queryKey: ['model', 'drawings'], queryFn: loadGuesser, staleTime: Infinity, gcTime: Infinity })
}

export function useGuesses(guesser: Guesser, ink: Ink): Guess[] | null {
  const queryClient = useQueryClient()
  const [own, setOwn] = useState<{ ink: Ink; scores: Float32Array } | null>(null)
  const [second, setSecond] = useState<(Second & { ink: Ink }) | null>(null)

  useEffect(() => {
    if (!ink.length) return
    let stale = false
    // A failed score leaves the last guess up; the next line starts a new worker.
    void guesser.score(render(ink, guesser.size)).then(
      scores => !stale && setOwn({ ink, scores }),
      () => undefined,
    )
    const timer = setTimeout(() => {
      const strokes = ink.map(s => s.map(([x = 0, y = 0]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]))
      // With "Browser only" the drawing must not leave the page, so the setting is read before anything is sent; if it
      // cannot be read, nothing is. A second opinion is a bonus: a server that is away or slow changes nothing.
      void queryClient
        .fetchQuery({ queryKey: keys.settings, queryFn: () => api.get('/api/settings') })
        .then(settings => (settings.second_opinion === 'on' ? api.post('/api/guess', { json: { strokes } }) : null))
        .then(
          answer => !stale && answer?.scores && setSecond({ ink, scores: answer.scores, share: answer.share }),
          () => undefined,
        )
    }, REST_MS)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [guesser, ink, queryClient])

  // The last guess stays up while the next line's is worked out, so the words do not flash.
  return useMemo(
    () => (ink.length && own ? combine(guesser.labels, own.scores, second?.ink === own.ink ? second : null) : null),
    [guesser, ink, own, second],
  )
}
