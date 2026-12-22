import { describe, expect, it } from 'vite-plus/test'
import { picturesEmpty, picturesError, removeFails } from '../../src/mocks/handlers'
import { openApp, screen, waitFor } from '../utils/render'
import { mock, server } from '../utils/server'

const removeButtons = () => screen.findAllByRole('button', { name: /^Remove picture from/ })

describe('My pictures', () => {
  it('shows each kept picture with a way to open it', async () => {
    openApp('/pictures')
    const open = await screen.findAllByRole('link', { name: /^Open picture from/ })
    expect(open.map(a => a.getAttribute('href'))).toEqual(['/?picture=2', '/?picture=1'])
  })

  it('removes a picture with an Undo, and only then tells the server', async () => {
    const { user } = openApp('/pictures')
    await user.click((await removeButtons())[0])
    expect(await removeButtons()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await removeButtons()).toHaveLength(2)
    expect(mock.pictures).toHaveLength(2)
  })

  it('tells the server once the chance to undo has passed', async () => {
    const { user } = openApp('/pictures')
    await user.click((await removeButtons())[0])
    await user.click((await removeButtons())[0])
    await waitFor(() => expect(mock.pictures).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await removeButtons()).toHaveLength(1)
  })

  it('brings a picture back when removing it fails', async () => {
    server.use(removeFails)
    const { user } = openApp('/pictures')
    await user.click((await removeButtons())[0])
    // A second removal sends the first one at once, rather than waiting out its window.
    await user.click((await removeButtons())[0])
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText(/The picture is back/)).toBeInTheDocument()
    expect(await removeButtons()).toHaveLength(2)
  })

  it('says how to get a first picture, and when the server cannot answer', async () => {
    server.use(picturesEmpty)
    const empty = openApp('/pictures')
    expect(await screen.findByText('No pictures yet')).toBeInTheDocument()
    empty.unmount()
    server.use(picturesError)
    openApp('/pictures')
    expect(await screen.findByRole('alert')).toHaveTextContent('503')
  })
})
