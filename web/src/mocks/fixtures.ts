// Sample data for the mock server (handlers.ts): the same records answer the unit and integration tests,
// every Storybook story and the visual suite's screenshots. Dates are fixed, so screenshots do not change.
import type { PictureOut, Settings, SystemStatus, Worksheet } from '../api'

export const defaultSettings: Settings = { record: 'on' }

const brush = (colour: string, width: number) => ({
  kind: 'marker' as const,
  colour,
  width,
  opacity: 1,
  hardness: 1,
  nib: 'round' as const,
  pressure: false,
})

const thumb = (body: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" width="160" height="100" fill="none" stroke-width="6" stroke-linecap="round">${body}</svg>`)}`

/** Two kept pictures: a sun and a house. */
export const pictures: PictureOut[] = [
  {
    id: 2,
    updated: '2026-11-09T09:12:00Z',
    thumbnail: thumb('<circle cx="80" cy="50" r="24" stroke="#f97316"/><path d="M80 8v10M80 82v10M38 50h10M112 50h10" stroke="#facc15"/>'),
    drawing: {
      width: 800,
      height: 500,
      strokes: [
        {
          id: 'sun',
          brush: brush('#f97316', 14),
          points: [
            [300, 250],
            [360, 180],
            [440, 180],
            [500, 250],
            [440, 320],
            [360, 320],
            [300, 250],
          ],
        },
      ],
    },
  },
  {
    id: 1,
    updated: '2026-11-08T17:40:00Z',
    thumbnail: thumb('<path d="M40 90V48l40-30 40 30v42z" stroke="#2563eb"/><path d="M70 90V66h20v24" stroke="#dc2626"/>'),
    drawing: {
      width: 800,
      height: 500,
      strokes: [
        {
          id: 'roof',
          brush: brush('#2563eb', 10),
          points: [
            [200, 250],
            [400, 100],
            [600, 250],
          ],
        },
      ],
    },
  },
]

export const worksheet: Worksheet = {
  id: 'picnic',
  title: 'Picnic',
  width: 1000,
  height: 700,
  // As the server sends it (src/app/worksheets.py).
  art: [
    { kind: 'label', x: 40, y: 50, r: 0, width: 0, height: 0, text: '1  Draw 4 sticks in the box.', count: 0 },
    { kind: 'box', x: 40, y: 70, r: 0, width: 400, height: 190, text: '', count: 0 },
    { kind: 'label', x: 520, y: 50, r: 0, width: 0, height: 0, text: '2  Colour 2 apples red.', count: 0 },
    { kind: 'apple', x: 560, y: 160, r: 40, width: 0, height: 0, text: '', count: 0 },
    { kind: 'apple', x: 655, y: 160, r: 40, width: 0, height: 0, text: '', count: 0 },
    { kind: 'apple', x: 750, y: 160, r: 40, width: 0, height: 0, text: '', count: 0 },
    { kind: 'apple', x: 845, y: 160, r: 40, width: 0, height: 0, text: '', count: 0 },
    { kind: 'apple', x: 940, y: 160, r: 40, width: 0, height: 0, text: '', count: 0 },
    { kind: 'label', x: 40, y: 320, r: 0, width: 0, height: 0, text: '3  Ring the biggest balloon.', count: 0 },
    { kind: 'balloon', x: 90, y: 420, r: 32, width: 0, height: 0, text: '', count: 0 },
    { kind: 'balloon', x: 210, y: 420, r: 60, width: 0, height: 0, text: '', count: 0 },
    { kind: 'balloon', x: 350, y: 420, r: 45, width: 0, height: 0, text: '', count: 0 },
    { kind: 'label', x: 520, y: 320, r: 0, width: 0, height: 0, text: '4  Join each group to its number.', count: 0 },
    { kind: 'berries', x: 600, y: 390, r: 50, width: 0, height: 0, text: '', count: 2 },
    { kind: 'berries', x: 600, y: 500, r: 50, width: 0, height: 0, text: '', count: 4 },
    { kind: 'berries', x: 600, y: 610, r: 50, width: 0, height: 0, text: '', count: 3 },
    { kind: 'number', x: 900, y: 390, r: 40, width: 0, height: 0, text: '3', count: 0 },
    { kind: 'number', x: 900, y: 500, r: 40, width: 0, height: 0, text: '2', count: 0 },
    { kind: 'number', x: 900, y: 610, r: 40, width: 0, height: 0, text: '4', count: 0 },
  ],
  questions: [
    { id: 'sticks', ask: 'Draw 4 sticks' },
    { id: 'apples', ask: 'Colour 2 apples red' },
    { id: 'balloon', ask: 'Ring the biggest balloon' },
    { id: 'groups', ask: 'Join each group to its number' },
  ],
}

export const GB = 1e9

const home = (total: number, free: number) => [{ name: 'home', path: '/home/ada/.pen', exists: true, total_bytes: total, free_bytes: free }]

export const systemStatus: SystemStatus = {
  version: '0.1.0',
  commit: '1427b94c0ffee5ea1d2b3c4d5e6f708192a3b4c5',
  python: '3.13.1',
  platform: 'Linux-6.8.0-x86_64-with-glibc2.39',
  started_at: '2026-11-09T08:00:00Z',
  folders: home(512 * GB, 210.4 * GB),
  services: [],
  pictures: pictures.length,
  home_bytes: 18_432,
}

/** The same server with its disk past the "nearly full" threshold. */
export const systemNearlyFull: SystemStatus = { ...systemStatus, home_bytes: 2.4 * GB, folders: home(512 * GB, 20 * GB) }
