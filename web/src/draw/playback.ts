// An answer played back from its log of changes, lines rubbed out along the way included: each line
// grows at the speed it was drawn, with the waits between lines cut short.
import { applyOp, type Drawing, type DrawingOp } from 'strata-react'

const PAUSE_MS = 300

const durationOf = (op: DrawingOp) => (op.op === 'add' ? Math.max(1, op.stroke.points.at(-1)?.[3] ?? 0) : 0)

export const playbackLength = (log: readonly DrawingOp[]) => log.reduce((total, op) => total + durationOf(op) + PAUSE_MS, 0)

/** The sheet as it was `ms` into the playback. */
export function drawingAt(blank: Drawing, log: readonly DrawingOp[], ms: number): Drawing {
  let drawing = blank
  let left = ms
  for (const op of log) {
    if (left <= 0) break
    const length = durationOf(op)
    if (op.op === 'add' && left < length) {
      const points = op.stroke.points.filter((p, i) => i === 0 || (p[3] ?? 0) <= left)
      return applyOp(drawing, { ...op, stroke: { ...op.stroke, points } })
    }
    drawing = applyOp(drawing, op)
    left -= length + PAUSE_MS
  }
  return drawing
}
