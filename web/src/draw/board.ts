// The picture on the drawing screen survives a reload, a closed tab or a flat battery: it is written to
// this browser after every line. `kept` says whether the gallery already has these strokes.
import { type Drawing, emptyDrawing } from 'strata-react'

export type Board = { drawing: Drawing; id: number | null; kept: boolean }

const KEY = 'strata-pen:board'

export const emptyBoard = (): Board => ({ drawing: emptyDrawing(0, 0), id: null, kept: true })

export function readBoard(): Board {
  try {
    const held = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Board | null
    return held && Array.isArray(held.drawing?.strokes) ? held : emptyBoard()
  } catch {
    // Unreadable storage (private mode, or a half-written value) starts a blank sheet.
    return emptyBoard()
  }
}

/** False when the browser would not hold it (full, or storage switched off). */
export function writeBoard(board: Board): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(board))
    return true
  } catch {
    return false
  }
}
