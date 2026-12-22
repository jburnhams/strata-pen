import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { http, HttpResponse } from 'msw'
import { defaultSettings } from '../../src/mocks/fixtures'
import { brushFor } from '../../src/draw/paint'
import { kept } from '../../src/keep'
import { mock, paths, sessionFails } from '../../src/mocks/handlers'
import drawings from '../../src/recognise/models/drawings.json'
import { draw, layOut, sheet } from '../utils/pen'
import { InThreadWorker } from '../utils/worker'
import { server } from '../utils/server'
import { openApp, screen, waitFor, within } from '../utils/render'

beforeEach(() => layOut(800, 400))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Guess my drawing', () => {
  it('guesses once something is drawn, and forgets it on New drawing', async () => {
    const { user } = openApp('/guess')
    expect(await screen.findByText(/Draw something/)).toBeVisible()
    draw(sheet(/^My drawing/), [100, 100], [400, 100])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Is it|I don't know/))
    await user.click(screen.getByRole('button', { name: 'New drawing' }))
    expect(screen.getByText(/Draw something/)).toBeVisible()
  })
})

describe('the second opinion', () => {
  it('is asked for once the pen rests, and can change the guess', async () => {
    const asked: unknown[] = []
    server.use(
      http.post(`*${paths.guess}`, async ({ request }) => {
        asked.push(await request.json())
        return HttpResponse.json({ scores: Object.fromEntries(drawings.labels.map(l => [l, l === 'octopus' ? 0 : -60])) })
      }),
    )
    openApp('/guess')
    await screen.findByText(/Draw something/)
    draw(sheet(/^My drawing/), [100, 100], [400, 100])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Is it an octopus?'), { timeout: 4000 })
    expect(asked).toHaveLength(1)
  })
})

describe('a server that cannot help', () => {
  it('leaves the browser guess standing', async () => {
    let asked = 0
    server.use(
      http.post(`*${paths.guess}`, () => {
        asked++
        return HttpResponse.json({ detail: 'no' }, { status: 500 })
      }),
    )
    openApp('/guess')
    await screen.findByText(/Draw something/)
    draw(sheet(/^My drawing/), [100, 100], [400, 100])
    await waitFor(() => expect(asked).toBe(1), { timeout: 4000 })
    expect(screen.getByRole('status')).toHaveTextContent(/Is it|I don't know/)
  })
})

describe('Browser only', () => {
  it('sends no drawing to the server', async () => {
    let read = 0
    let asked = 0
    server.use(
      http.get(`*${paths.settings}`, () => {
        read++
        return HttpResponse.json({ ...defaultSettings, second_opinion: 'off' })
      }),
      http.post(`*${paths.guess}`, () => {
        asked++
        return HttpResponse.json({ scores: null })
      }),
    )
    openApp('/guess')
    await screen.findByText(/Draw something/)
    draw(sheet(/^My drawing/), [100, 100], [400, 100])
    await waitFor(() => expect(read).toBe(1), { timeout: 4000 })
    await new Promise(done => setTimeout(done, 100))
    expect(asked).toBe(0)
  })
})

describe('a guessing worker that crashes', () => {
  it('leaves the page working', async () => {
    let crashed = 0
    vi.stubGlobal(
      'Worker',
      class extends InThreadWorker {
        postMessage() {
          crashed++
          queueMicrotask(() => this.onerror?.())
        }
      },
    )
    openApp('/guess')
    await screen.findByText(/Draw something/)
    draw(sheet(/^My drawing/), [100, 100], [400, 100])
    await waitFor(() => expect(crashed).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: 'New drawing' })).toBeVisible()
  })
})

describe('the list of things', () => {
  it('shows what can be guessed, and finds one', async () => {
    const { user } = openApp('/guess')
    await user.click(await screen.findByRole('button', { name: 'What can you guess?' }))
    const list = await screen.findByRole('dialog')
    expect(within(list).getByText('octopus')).toBeVisible()
    expect(within(list).queryByText('animal migration')).toBeNull()
    await user.type(within(list).getByRole('searchbox'), 'zzz')
    expect(within(list).getByText("I don't know that one.")).toBeVisible()
  })
})

describe('Write', () => {
  it('reads an upright line as a one in numbers and keeps the choice in the URL', async () => {
    const { user, router } = openApp('/write')
    expect(await screen.findByText(/Print on the lines/)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Numbers' }))
    expect(router.state.location.search).toBe('?kind=numbers')
    draw(sheet(/^My writing/), [200, 60], [200, 260])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('I read: 1'))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    draw(sheet(/^My writing/), [200, 60], [200, 260])
    await user.click(screen.getByRole('button', { name: 'Start again' }))
    expect(screen.getByText(/Print on the lines/)).toBeVisible()
  })
})

describe('keeping a sitting', () => {
  it('sends a game with its guesses, and the writing left before the pen rested', async () => {
    const { user } = openApp('/guess')
    await screen.findByText(/Draw something/)
    draw(sheet(/^My drawing/), [100, 100], [400, 100])
    await waitFor(() => expect(Object.values(mock.sessions)).toHaveLength(1), { timeout: 4000 })
    expect(Object.values(mock.sessions)[0]).toMatchObject({ kind: 'guess', drawing: { strokes: [{}] } })
    await user.click(screen.getByRole('button', { name: 'New drawing' }))
    draw(sheet(/^My drawing/), [100, 200], [400, 200])
    await user.click(screen.getByRole('link', { name: 'Draw' }))
    await waitFor(() => expect(Object.values(mock.sessions)).toHaveLength(2))
  })

  it('sends writing with what was read, even nothing, and on as the page is closed', async () => {
    openApp('/write')
    await screen.findByText(/Print on the lines/)
    draw(sheet(/^My writing/), [200, 60], [200, 260])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('I read:'))
    window.dispatchEvent(new Event('pagehide'))
    await waitFor(() => expect(Object.values(mock.sessions)[0]).toMatchObject({ kind: 'write', context: 'letters' }))
  })

  it('changes nothing on the screen when the server is away', async () => {
    server.use(sessionFails)
    openApp('/write')
    await screen.findByText(/Print on the lines/)
    draw(sheet(/^My writing/), [200, 60], [200, 260])
    window.dispatchEvent(new Event('pagehide'))
    await new Promise(done => setTimeout(done, 1200))
    expect(screen.getByRole('status')).toHaveTextContent('I read:')
  })

  it('lets a small send outlive the page', async () => {
    const sent = vi.spyOn(globalThis, 'fetch')
    openApp('/write')
    await screen.findByText(/Print on the lines/)
    draw(sheet(/^My writing/), [200, 60], [200, 260])
    window.dispatchEvent(new Event('pagehide'))
    await waitFor(() => expect(Object.keys(mock.sessions)).toHaveLength(1))
    expect(sent.mock.calls.find(([, init]) => init?.method === 'PUT')?.[1]?.keepalive).toBe(true)
  })

  it('gives a sheet that never said its size the size of its ink', () => {
    const stroke = { id: 's1', brush: brushFor('pen', '#000000', 's'), points: [[30.5, 12]] as [number, number][] }
    expect(kept({ width: 0, height: 0, strokes: [stroke] })).toMatchObject({ width: 31, height: 12 })
  })
})
