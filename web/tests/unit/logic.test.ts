import { readFileSync } from 'node:fs'
import { colorSchemeScript, type DrawingOp, emptyDrawing, format, type Stroke } from 'strata-react'
import { describe, expect, it } from 'vite-plus/test'
import { fromServer } from '../../src/api'
import { emptyBoard, readBoard, writeBoard } from '../../src/draw/board'
import { brushFor, stampSrc, widthOf } from '../../src/draw/paint'
import { drawingAt, playbackLength } from '../../src/draw/playback'
import { systemNearlyFull, systemStatus } from '../../src/mocks/fixtures'
import { describeDisk, homeDisk, ofSize } from '../../src/screens/SystemScreen'
import { hints } from '../../src/screens/WorksheetScreen'

describe('the paint box', () => {
  it('gives each tool its own brush and width', () => {
    expect(brushFor('crayon', '#dc2626', 'l')).toMatchObject({ kind: 'pencil', colour: '#dc2626', width: widthOf('crayon', 'l') })
    expect(brushFor('rainbow', '#dc2626', 's').rainbow).toBe(true)
    expect(brushFor('rubber', '#dc2626', 'm')).toMatchObject({ colour: '#ffffff', opacity: 1, width: 48 })
    expect(brushFor('pen', '#000000', 'm').pressure).toBe(true)
    expect(brushFor('marker', '#000000', 'm').opacity).toBeLessThan(1)
    expect(brushFor('stamp', '#000000', 's').width).toBe(48)
    expect(stampSrc('frog')).toContain('stamp-frog.svg')
  })
})

describe('what the browser holds', () => {
  it('gives back what was written, and a blank sheet for nothing or nonsense', () => {
    const store = new Map<string, string>()
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    } as Storage
    expect(readBoard()).toEqual(emptyBoard())
    const board = { drawing: emptyDrawing(3, 4), id: 7, kept: false }
    expect(writeBoard(board)).toBe(true)
    expect(readBoard()).toEqual(board)
    store.set('strata-pen:board', '{')
    expect(readBoard()).toEqual(emptyBoard())
    globalThis.localStorage = {
      setItem: () => {
        throw new Error('full')
      },
    } as unknown as Storage
    expect(writeBoard(board)).toBe(false)
  })

  it('drops the nulls a server writes for absent fields', () => {
    const drawing = { width: 1, height: 1, strokes: [{ id: 'a', note: null, stamp: null, points: [[0, 0]] }] }
    expect(fromServer(drawing as never).strokes[0]).toEqual({ id: 'a', points: [[0, 0]] })
  })
})

describe('playing an answer back', () => {
  const stroke: Stroke = {
    id: 'a',
    brush: brushFor('pen', '#000000', 's'),
    points: [
      [0, 0, 0.5, 0],
      [5, 0, 0.5, 100],
      [9, 0, 0.5, 200],
    ],
  }
  const log: DrawingOp[] = [
    { op: 'add', stroke, index: 0 },
    { op: 'remove', stroke, index: 0 },
  ]
  const blank = emptyDrawing(10, 10)

  it('grows each line at the speed it was drawn, then takes away what was rubbed out', () => {
    expect(playbackLength(log)).toBe(800)
    expect(drawingAt(blank, log, 0).strokes).toHaveLength(0)
    expect(drawingAt(blank, log, 120).strokes[0].points).toHaveLength(2)
    expect(drawingAt(blank, log, 400).strokes[0].points).toHaveLength(3)
    expect(drawingAt(blank, log, 800).strokes).toHaveLength(0)
  })
})

describe('playing back a line with no timing', () => {
  it('draws it at once', () => {
    const untimed: DrawingOp[] = [
      {
        op: 'add',
        stroke: {
          id: 'b',
          brush: brushFor('pen', '#000000', 's'),
          points: [
            [0, 0],
            [1, 1],
          ],
        },
        index: 0,
      },
    ]
    expect(playbackLength(untimed)).toBe(301)
    expect(drawingAt(emptyDrawing(10, 10), untimed, 0.5).strokes[0].points).toHaveLength(2)
  })
})

describe('the worksheet', () => {
  it('has a hint for every near miss the server names', () => {
    for (const reason of ['off_by_one', 'too_few', 'too_many', 'wrong_colour', 'wrong_objects', 'missing_join', 'wrong_join', 'empty'])
      expect(hints[reason]).toBeTruthy()
  })
})

describe('the System finding', () => {
  it("reads the home folder's disk and names the threshold crossed", () => {
    expect(homeDisk(systemStatus)).toEqual({ size: 512e9, used: 512e9 - 210.4e9, free: 210.4e9 })
    expect(
      homeDisk({
        ...systemStatus,
        folders: [{ name: 'home', path: '/x', exists: false, free_bytes: null, total_bytes: null }],
      }),
    ).toBeUndefined()
    expect(ofSize(301.6e9, 512e9)).toBe(`${format.bytes(301.6e9, 'GB')} of ${format.bytes(512e9, 'GB')}`)
    expect(describeDisk(systemStatus)).toBe(`Everything is running. The data disk is 59% full, with ${format.bytes(210.4e9)} free.`)
    expect(describeDisk(systemNearlyFull)).toMatch(/^The data disk is 96% full, .* Free space before pictures stop saving\.$/)
    const filling = {
      ...systemStatus,
      folders: [{ name: 'home', path: '/x', exists: true, total_bytes: 100, free_bytes: 15 }],
    }
    expect(describeDisk(systemStatus, false)).toBe(
      `The server is not answering. When last read, the data disk was 59% full, with ${format.bytes(210.4e9)} free.`,
    )
    expect(describeDisk(filling)).toBe(`The data disk is 85% full, with ${format.bytes(15)} free. Nothing needs doing yet.`)
    const unread = { ...systemStatus, folders: [] }
    expect(describeDisk(unread)).toBe('Everything is running. The data disk could not be read.')
    expect(describeDisk(unread, false)).toBe('The server is not answering.')
  })
})

describe('index.html', () => {
  it('inlines the colour-scheme script ThemeProvider expects, so a dark page does not flash light', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain(`<script>${colorSchemeScript()}</script>`)
  })
})
