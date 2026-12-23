// Sample data for the mock server (handlers.ts): the same records answer the unit and integration tests,
// every Storybook story and the visual suite's screenshots. Dates are fixed, so screenshots do not change.
import exercisesJson from './exercises.json'
import worksheetJson from './worksheet.json'
import type { PictureOut, Settings, SystemStatus, Worksheet } from '../api'

export const defaultSettings: Settings = { record: 'on', second_opinion: 'on' }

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

/** As the server sends it (`GET /api/worksheets`, from src/app/worksheets.py). */
export const worksheet = worksheetJson as Worksheet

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

/** As the server sends them (`GET /api/exercises`, from src/app/exercises.py): a trace and a colouring. */
export const exercises = exercisesJson as Worksheet[]
