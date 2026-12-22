import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { checkFails } from '../../src/mocks/handlers'
import { draw, layOut, sheet } from '../utils/pen'
import { openApp, screen } from '../utils/render'
import { mock, server } from '../utils/server'

beforeEach(() => layOut())
afterEach(() => vi.restoreAllMocks())

const picnic = () => screen.findByRole('img', { name: /^Picnic/ })

describe('Worksheet', () => {
  it('sends the lines with their timing and says what is right and what to try', async () => {
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByRole('heading', { name: '1 of 4 right' })).toBeInTheDocument()
    expect(screen.getByText('Nearly: count them once more.')).toBeInTheDocument()
    const sent = mock.answers[0] as { drawing: { width: number; strokes: { points: number[][] }[] }; events: unknown[] }
    expect([sent.drawing.width, sent.events.length, sent.drawing.strokes[0].points[0].length]).toEqual([1000, 1, 4])
    // Another line, and the old marks no longer apply.
    draw(sheet(/^Picnic/), [300, 100], [300, 220])
    expect(screen.getByRole('heading', { name: 'What to do' })).toBeInTheDocument()
  })

  it('takes whole lines away with the rubber and plays the answer back', async () => {
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [300, 100])
    await user.click(screen.getByRole('radio', { name: 'Rubber' }))
    draw(sheet(/^Picnic/), [200, 50], [200, 150])
    expect(sheet(/^Picnic/)).toHaveAccessibleName('Picnic, 0 marks')
    await user.click(screen.getByRole('button', { name: 'Play back' }))
    expect(screen.getByRole('img', { name: 'Playing back your answer' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop' }))
    expect(sheet(/^Picnic/)).toBeInTheDocument()
  })

  it('keeps the drawing when checking fails', async () => {
    server.use(checkFails)
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText(/Your drawing is still here/)).toBeInTheDocument()
    expect(sheet(/^Picnic/)).toHaveAccessibleName('Picnic, 1 mark')
  })
  it('returns to the sheet when the playing back is over, and starts again', async () => {
    const { user } = openApp('/worksheet')
    draw(await picnic(), [100, 100], [100, 220])
    await user.click(screen.getByRole('radio', { name: 'Colour in' }))
    await user.click(screen.getByRole('radio', { name: 'Red' }))
    draw(sheet(/^Picnic/), [300, 100], [300, 220])
    await user.click(screen.getByRole('button', { name: 'Play back' }))
    expect(await screen.findByRole('img', { name: /^Picnic/ }, { timeout: 3000 })).toHaveAccessibleName('Picnic, 2 marks')
    await user.click(screen.getByRole('button', { name: 'Start again' }))
    expect(sheet(/^Picnic/)).toHaveAccessibleName('Picnic, 0 marks')
  })
})
