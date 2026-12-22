import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { exercisesError } from '../../src/mocks/handlers'
import { draw, layOut, sheet } from '../utils/pen'
import { openApp, screen } from '../utils/render'
import { server } from '../utils/server'

beforeEach(() => layOut())
afterEach(() => vi.restoreAllMocks())

describe('Trace and colour', () => {
  it('sends the raw recording with the answer, and says how close it was', async () => {
    let sent: { response: unknown; recording: { events: { type: string; samples: unknown[] }[] } } | undefined
    server.use(
      http.post('*/api/worksheets/line/answers', async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json({
          answer_id: 1,
          message: 'Stay nearer the grey line.',
          highlight: [],
          results: [{ part: 'line', correct: false, reason: 'off_line', measures: [{ label: 'Stayed on the line', share: 0.62 }] }],
        })
      }),
    )
    const { user } = openApp('/exercises')
    draw(await screen.findByRole('img', { name: /^Straight road/ }), [100, 350], [800, 350])
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByText('Stayed on the line: 62%')).toBeInTheDocument()
    expect(sent!.recording.events).toMatchObject([{ type: 'stroke' }])
    expect(sent!.recording.events[0].samples.length).toBeGreaterThan(1)
  })

  it('changes exercise from the picker, starting a clean sheet', async () => {
    const { user } = openApp('/exercises')
    draw(await screen.findByRole('img', { name: /^Straight road/ }), [100, 350], [800, 350])
    await user.click(screen.getByRole('radio', { name: 'House' }))
    expect(sheet(/^House/)).toHaveAccessibleName('House, 0 marks')
  })

  it('opens the first exercise when the link names one there is not', async () => {
    openApp('/exercises?exercise=gone')
    expect(await screen.findByRole('img', { name: /^Straight road/ })).toBeInTheDocument()
  })

  it('says so when the server cannot be reached', async () => {
    server.use(exercisesError)
    openApp('/exercises')
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})
