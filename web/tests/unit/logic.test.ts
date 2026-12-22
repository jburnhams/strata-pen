import { readFileSync } from 'node:fs'
import { type CanvasResponse, colorSchemeScript, emptyDrawing, format } from 'strata-react'
import { describe, expect, it } from 'vite-plus/test'
import { fromServer } from '../../src/api'
import { emptyBoard, readBoard, writeBoard } from '../../src/draw/board'
import { brushFor, stampSrc, widthOf } from '../../src/draw/paint'
import { canvasAt, playbackLength } from '../../src/draw/playback'
import { systemNearlyFull, systemStatus } from '../../src/mocks/fixtures'
import { describeDisk, homeDisk, ofSize } from '../../src/screens/SystemScreen'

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

describe('playing back an answer', () => {
  const response: CanvasResponse = {
    kind: 'canvas',
    version: 1,
    submittedAt: 0,
    events: [
      {
        seq: 1,
        t: 0,
        type: 'stroke',
        pointer: 'pen',
        ink: 'black',
        points: [
          [0, 0, 0, 0.5],
          [5, 5, 100, 0.5],
          [9, 9, 200, 0.5],
        ],
      },
      { seq: 2, t: 900, type: 'undo', target: 1 },
    ],
  }

  it('grows each line at the speed it was drawn, then takes away what was undone', () => {
    expect(playbackLength(response.events)).toBe(800)
    expect(canvasAt(response, 0).events).toHaveLength(0)
    expect(canvasAt(response, 120).events[0]).toMatchObject({
      points: [
        [0, 0, 0, 0.5],
        [5, 5, 100, 0.5],
      ],
    })
    expect(canvasAt(response, 400).events).toHaveLength(1)
    expect(canvasAt(response, 800).events).toHaveLength(2)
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
