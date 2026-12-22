// Every sitting at the app is kept by the server (src/app/sittings.py), without a child pressing anything: a moment
// after the pen rests the whole of it is sent again under the same name, and the last of it is sent when the sheet is
// cleared or left. The server drops it while recording is off. It is a bonus to the child's screen, so a server that
// is away changes nothing there; the next line sends everything again.
import { useEffect, useRef } from 'react'
import type { Drawing } from 'strata-react'
import { api, toServer } from './api'
import type { Schema } from './api.generated'

export type Sitting = Partial<Schema<'SittingIn'>> & Pick<Schema<'SittingIn'>, 'kind'>

/** How long the pen rests before the sitting is sent. */
export const KEEP_MS = 1000
const KEEPALIVE_BYTES = 60_000

/** The drawing as the server takes it. A sheet that never said its size is as big as its ink. */
export function kept(drawing: Drawing): Schema<'Drawing'> {
  const points = drawing.strokes.flatMap(s => s.points)
  // Not `Math.max(...points)`: a long drawing has more points than a call can take.
  const span = (axis: 0 | 1) => Math.min(20000, Math.max(1, Math.ceil(points.reduce((far, p) => Math.max(far, p[axis] as number), 0))))
  return toServer({ ...drawing, width: drawing.width || span(0), height: drawing.height || span(1) })
}

/** Keeps `sitting` under `name` as it changes; with no name there is nothing to keep yet. */
export function useKeep(name: string | undefined, sitting: Sitting | null) {
  const waiting = useRef<{ name: string; sitting: Sitting; timer: number } | null>(null)
  const body = name && sitting ? JSON.stringify(sitting) : null

  useEffect(() => {
    // Another sitting has begun, or this one was cleared: what was waiting is its last word.
    if (waiting.current && waiting.current.name !== name) send(waiting)
    if (!name || !body) return
    window.clearTimeout(waiting.current?.timer)
    waiting.current = { name, sitting: JSON.parse(body) as Sitting, timer: window.setTimeout(() => send(waiting), KEEP_MS) }
  }, [name, body])

  useEffect(() => {
    const leave = () => send(waiting)
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [])
}

function send(waiting: { current: { name: string; sitting: Sitting; timer: number } | null }) {
  const due = waiting.current
  if (!due) return
  waiting.current = null
  window.clearTimeout(due.timer)
  const json = due.sitting as Schema<'SittingIn'>
  // `keepalive` lets the send finish after the page has gone, but browsers refuse it over 64 KiB, so a bigger
  // sitting is sent without: closing the page may then lose what was drawn since the pen last rested.
  const keepalive = new Blob([JSON.stringify(json)]).size < KEEPALIVE_BYTES
  void api.put('/api/sessions/{key}', { path: { key: due.name }, json, keepalive }).catch(() => undefined)
}
