// An answer played back from its event log, undos and rubbings out included: each line grows at the speed it
// was drawn, with the waits between events cut short.
import type { CanvasEvent, CanvasResponse } from 'strata-react'

const PAUSE_MS = 300

const durationOf = (e: CanvasEvent) => (e.type === 'stroke' ? Math.max(1, e.points.at(-1)![2]) : 0)

export const playbackLength = (events: readonly CanvasEvent[]) => events.reduce((total, e) => total + durationOf(e) + PAUSE_MS, 0)

/** The response as it was `ms` into the playback. */
export function canvasAt(response: CanvasResponse, ms: number): CanvasResponse {
  const events: CanvasEvent[] = []
  let left = ms
  for (const e of response.events) {
    if (left <= 0) break
    const length = durationOf(e)
    if (e.type === 'stroke' && left < length) {
      events.push({ ...e, points: e.points.filter((p, i) => i === 0 || p[2] <= left) })
      break
    }
    events.push(e)
    left -= length + PAUSE_MS
  }
  return { ...response, events }
}
