import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { draw, layOut, sheet } from '../utils/pen'
import { openApp, screen, waitFor } from '../utils/render'

beforeEach(() => layOut(800, 400))
afterEach(() => vi.restoreAllMocks())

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
