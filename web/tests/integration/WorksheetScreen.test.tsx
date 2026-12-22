import { http } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { checkAllRight, checkFails } from '../../src/mocks/handlers'
import { draw, layOut, sheet } from '../utils/pen'
import { openApp, screen, waitFor } from '../utils/render'
import { mock, server } from '../utils/server'

beforeEach(() => layOut())
afterEach(() => vi.restoreAllMocks())

const picnic = () => screen.findByRole('img', { name: /^Picnic/ })
const done = () => screen.getByRole('button', { name: 'Done' })
const events = () => (mock.answers[0] as { response: { events: { type: string }[] } }).response.events

describe('Worksheet', () => {
  it('sends the event log and says what is right and what to try', async () => {
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(done())
    expect(await screen.findByRole('heading', { name: '1 of 4 right' })).toBeInTheDocument()
    expect(screen.getByText('Count the red ones again.')).toBeInTheDocument()
    expect(events().map(e => e.type)).toEqual(['stroke'])
    // Another line, and the old marks no longer apply.
    draw(sheet(/^Picnic/), [300, 100], [300, 220])
    expect(screen.getByRole('heading', { name: 'What to do' })).toBeInTheDocument()
  })

  it('colours by name, and plays the answer back', async () => {
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [300, 100])
    await user.click(screen.getByRole('radio', { name: 'Colour in' }))
    await user.click(screen.getByRole('radio', { name: 'red' }))
    screen.getByRole('button', { name: 'Colour apple 1 red' }).focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('button', { name: 'Play back' }))
    expect(screen.getByRole('img', { name: /^Playing back your answer/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(sheet(/^Picnic/)).toHaveAccessibleName('Picnic, 1 mark')
    await user.click(screen.getByRole('button', { name: 'Play back' }))
    expect(await screen.findByRole('img', { name: /^Picnic/ }, { timeout: 3000 })).toHaveAccessibleName('Picnic, 1 mark')
    await user.click(done())
    await screen.findByRole('heading', { name: '1 of 4 right' })
    expect(events().map(e => e.type)).toEqual(['stroke', 'fill'])
  })

  it('locks a sheet that is all right, and starts again', async () => {
    server.use(checkAllRight)
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(done())
    expect(await screen.findByRole('heading', { name: '4 of 4 right' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start again' }))
    expect(sheet(/^Picnic/)).toHaveAccessibleName('Picnic, 0 marks')
    expect(screen.getByRole('button', { name: 'Play back' })).toBeDisabled()
  })

  it('drops a mark that arrives after the drawing has moved on', async () => {
    let answer = () => {}
    const held = new Promise<void>(resolve => (answer = resolve))
    server.use(
      http.post('*/api/worksheets/:id/answers', async () => {
        await held
      }),
    )
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(done())
    expect(await screen.findByText('Checking…')).toBeInTheDocument()
    draw(sheet(/^Picnic/), [300, 100], [300, 220])
    answer()
    await waitFor(() => expect(screen.queryByText('Checking…')).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'What to do' })).toBeInTheDocument()
  })

  it('keeps the drawing when checking fails', async () => {
    server.use(checkFails)
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(done())
    expect(await screen.findByText(/Your drawing is still here/)).toBeInTheDocument()
    expect(sheet(/^Picnic/)).toHaveAccessibleName('Picnic, 1 mark')
  })
})
