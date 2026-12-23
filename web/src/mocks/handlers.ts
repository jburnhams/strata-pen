// The mock server: MSW handlers for every endpoint the app calls, answering like a healthy server.
// One set serves the jsdom tests (Node, tests/utils/server.ts), Storybook (a service worker,
// .storybook/preview.tsx) and the visual suite (Node, strata-visual.config.ts), so the app's real
// fetch, query and DataView code runs in all three and nothing is a module mock.
//
// The named handlers below each replace one route to put a test, story or screenshot into another
// state: `server.use(picturesError)` in a test, `msw.use(picturesError)` in a story's beforeEach,
// `states: { error: [picturesError] }` in the visual config.
import { delay, HttpResponse, http } from 'msw'
import type { Marked, PictureOut, Settings } from '../api'
import { defaultSettings, exercises, pictures, systemNearlyFull as nearlyFull, systemStatus, worksheet } from './fixtures'

/** What the mock server holds. Writes change it, so a test can keep a picture and see it listed. */
export const mock = {
  settings: { ...defaultSettings } as Settings,
  pictures: [...pictures] as PictureOut[],
  answers: [] as unknown[],
  sessions: {} as Record<string, unknown>,
}

/** Back to the healthy state: call between tests and stories. */
export function resetMock() {
  mock.settings = { ...defaultSettings }
  mock.pictures = [...pictures]
  mock.answers = []
  mock.sessions = {}
}

// Matched as paths, so they answer whatever origin and base the app runs under.
const at = (path: string) => `*${path}`

/** The endpoints, as the server's paths (src/app/server/app.py; the same keys as api.generated.ts). */
export const paths = {
  health: '/api/health',
  system: '/api/system',
  settings: '/api/settings',
  pictures: '/api/pictures',
  picture: '/api/pictures/:id',
  worksheets: '/api/worksheets',
  exercises: '/api/exercises',
  answers: '/api/worksheets/:id/answers',
  guess: '/api/guess',
  session: '/api/sessions/:key',
} as const

const summary = ({ id, thumbnail, updated }: PictureOut) => ({ id, thumbnail, updated })
const missing = (id: unknown) => HttpResponse.json({ detail: `There is no picture ${String(id)}.` }, { status: 404 })

async function keep(request: Request, id: number) {
  const body = (await request.json()) as Pick<PictureOut, 'drawing' | 'thumbnail'>
  const picture = { ...body, id, updated: '2026-11-09T09:30:00Z' }
  mock.pictures = [picture, ...mock.pictures.filter(p => p.id !== id)]
  return HttpResponse.json(summary(picture))
}

export const handlers = [
  http.put(at(paths.session), async ({ request, params }) => {
    mock.sessions[String(params.key)] = await request.json()
    return HttpResponse.json({ kept: true })
  }),
  // No second opinion, as a server that has not fetched its model yet answers.
  http.post(at(paths.guess), () => HttpResponse.json({ scores: null })),
  http.get(at(paths.health), () => HttpResponse.json({ ok: true, version: systemStatus.version, commit: systemStatus.commit })),
  http.get(at(paths.system), () => HttpResponse.json({ ...systemStatus, pictures: mock.pictures.length })),
  http.get(at(paths.settings), () => HttpResponse.json(mock.settings)),
  http.put(at(paths.settings), async ({ request }) => {
    mock.settings = { ...mock.settings, ...((await request.json()) as Partial<Settings>) }
    return HttpResponse.json(mock.settings)
  }),
  http.get(at(paths.pictures), () => HttpResponse.json(mock.pictures.map(summary))),
  http.post(at(paths.pictures), ({ request }) => keep(request, Math.max(0, ...mock.pictures.map(p => p.id)) + 1)),
  http.get(at(paths.picture), ({ params }) => {
    const found = mock.pictures.find(p => p.id === Number(params.id))
    return found ? HttpResponse.json(found) : missing(params.id)
  }),
  http.put(at(paths.picture), ({ request, params }) =>
    mock.pictures.some(p => p.id === Number(params.id)) ? keep(request, Number(params.id)) : missing(params.id),
  ),
  http.delete(at(paths.picture), ({ params }) => {
    const found = mock.pictures.find(p => p.id === Number(params.id))
    if (!found) return missing(params.id)
    mock.pictures = mock.pictures.filter(p => p !== found)
    return HttpResponse.json(summary(found))
  }),
  http.get(at(paths.worksheets), () => HttpResponse.json([worksheet])),
  http.get(at(paths.exercises), () => HttpResponse.json(exercises)),
  http.post(at(paths.answers), async ({ request }) => {
    mock.answers.push(await request.json())
    // A fixed marking, some right and some not: the server's own marking is tested in Python.
    const marked: Marked = {
      answer_id: mock.answers.length,
      message: 'Count the red ones again.',
      highlight: ['apple1'],
      results: [
        { part: 'sticks', correct: true, reason: null, measures: [] },
        { part: 'apples', correct: false, reason: 'wrong_count', measures: [] },
        { part: 'balloon', correct: false, reason: 'empty', measures: [] },
        { part: 'groups', correct: false, reason: 'missing', measures: [] },
      ],
    }
    return HttpResponse.json(marked)
  }),
]

// States. A request that never answers is "loading"; 503 is a server that is down.
const down = () => new HttpResponse(null, { status: 503, statusText: 'Service Unavailable' })

export const picturesLoading = http.get(at(paths.pictures), () => delay('infinite'))
export const picturesEmpty = http.get(at(paths.pictures), () => HttpResponse.json([]))
export const picturesError = http.get(at(paths.pictures), down)
export const keepFails = http.post(at(paths.pictures), down)
export const changeFails = http.put(at(paths.picture), down)
export const removeFails = http.delete(at(paths.picture), down)
export const worksheetsError = http.get(at(paths.worksheets), down)
export const exercisesError = http.get(at(paths.exercises), down)
export const sessionFails = http.put(at(paths.session), down)
export const checkFails = http.post(at(paths.answers), down)

export const systemLoading = http.get(at(paths.system), () => delay('infinite'))
export const systemError = http.get(at(paths.system), () => new HttpResponse(null, { status: 503, statusText: 'Service Unavailable' }))
export const systemNearlyFull = http.get(at(paths.system), () => HttpResponse.json(nearlyFull))

export const settingsLoading = http.get(at(paths.settings), () => delay('infinite'))
export const settingsError = http.get(at(paths.settings), () => new HttpResponse(null, { status: 503, statusText: 'Service Unavailable' }))
export const saveSettingsFails = http.put(
  at(paths.settings),
  () => new HttpResponse(null, { status: 503, statusText: 'Service Unavailable' }),
)
/** A server installed from a wheel (no source commit) whose home folder's disk could not be read. */
export const systemUnread = http.get(at(paths.system), () => HttpResponse.json({ ...systemStatus, commit: null, folders: [] }))
/** Every part right: the sheet locks and offers to start again. */
export const checkAllRight = http.post(at(paths.answers), () =>
  HttpResponse.json({
    answer_id: 1,
    message: 'Well done.',
    highlight: [],
    results: ['sticks', 'apples', 'balloon', 'groups'].map(part => ({ part, correct: true, reason: null, measures: [] })),
  } satisfies Marked),
)
