import { renderWithStrata } from 'strata-react/testing'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { DrawScreen } from '../../src/screens/DrawScreen'
import { changeFails, keepFails } from '../../src/mocks/handlers'
import { draw, layOut, sheet } from '../utils/pen'
import { openApp, screen, waitFor } from '../utils/render'
import { mock, server } from '../utils/server'

// jsdom makes no picture files: the small PNG the gallery is sent is stood in for.
beforeEach(() => {
  localStorage.clear()
  layOut()
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png'], { type: 'image/png' })))
})
afterEach(() => {
  vi.restoreAllMocks()
  // jsdom has neither, so a test that adds them takes them away again.
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

const picture = () => sheet(/^My picture/)
const strokes = () => (JSON.parse(localStorage.getItem('strata-pen:board') ?? '{}') as { drawing: { strokes: unknown[] } }).drawing.strokes

describe('Draw', () => {
  it('writes every line to the browser, and takes it back with Undo', async () => {
    const { user } = openApp('/')
    expect(screen.getByRole('button', { name: 'Keep' })).toBeDisabled()
    draw(picture(), [100, 100], [200, 120])
    expect(picture()).toHaveAccessibleName('My picture, 1 mark')
    expect(strokes()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(strokes()).toHaveLength(0)
  })

  it('still has the picture after a reload', () => {
    openApp('/').unmount()
    openApp('/').unmount()
    const first = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    first.unmount()
    openApp('/')
    expect(picture()).toHaveAccessibleName('My picture, 1 mark')
  })

  it('keeps a picture in the gallery, then keeps changes over it', async () => {
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(mock.pictures).toHaveLength(3))
    draw(picture(), [100, 300], [200, 320])
    await user.click(await screen.findByRole('button', { name: /Keep|Kept/ }))
    await waitFor(() => expect(mock.pictures[0].drawing.strokes).toHaveLength(2))
    expect(mock.pictures).toHaveLength(3)
  })

  it('says when keeping fails, with the picture still there', async () => {
    server.use(keepFails)
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The picture is still here.')
    expect(strokes()).toHaveLength(1)
  })

  it('starts a new picture, which Undo brings back', async () => {
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'New picture' }))
    expect(strokes()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(strokes()).toHaveLength(1)
  })

  it('is still the kept picture after New picture is undone, and another one if drawn on instead', async () => {
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(mock.pictures).toHaveLength(3))
    await user.click(screen.getByRole('button', { name: 'New picture' }))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    draw(picture(), [100, 300], [200, 320])
    await user.click(await screen.findByRole('button', { name: /Keep|Kept/ }))
    await waitFor(() => expect(mock.pictures[0].drawing.strokes).toHaveLength(2))
    expect(mock.pictures).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'New picture' }))
    draw(picture(), [300, 300], [400, 320])
    await user.click(await screen.findByRole('button', { name: /Keep|Kept/ }))
    await waitFor(() => expect(mock.pictures).toHaveLength(4))
  })

  it('opens a picture from the gallery, keeping the unkept one first', async () => {
    const first = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    first.unmount()
    const { router } = openApp('/?picture=2')
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(mock.pictures).toHaveLength(3)
    expect(await screen.findByRole('img', { name: 'My picture, 1 mark' })).toBeInTheDocument()
    expect((strokes()[0] as { id: string }).id).toBe('sun')
  })

  it('stamps a picture and offers colours only where they apply', async () => {
    const { user } = openApp('/')
    await user.click(screen.getByRole('radio', { name: 'Stamps' }))
    await user.click(screen.getByRole('radio', { name: 'Frog' }))
    draw(picture(), [100, 100], [200, 120])
    expect((strokes()[0] as { stamp: string }).stamp).toMatch(/stamp-frog\.svg$/)
    await user.click(screen.getByRole('radio', { name: 'Rainbow' }))
    await user.click(screen.getByRole('radio', { name: 'Big' }))
    await user.click(screen.getByRole('radio', { name: 'Pen' }))
    await user.click(screen.getByRole('radio', { name: 'Red' }))
    draw(picture(), [100, 300], [200, 320])
    expect((strokes()[1] as { brush: unknown }).brush).toMatchObject({ colour: '#dc2626', width: 18 })
    await user.click(screen.getByRole('radio', { name: 'Rubber' }))
    expect(screen.queryByRole('radiogroup', { name: 'Colour' })).not.toBeInTheDocument()
  })
  it('saves the picture as a file', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:picture')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Save image' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
  })

  it('keeps a picture as a new one when it has left the gallery', async () => {
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(mock.pictures).toHaveLength(3))
    mock.pictures = []
    draw(picture(), [100, 300], [200, 320])
    await user.click(await screen.findByRole('button', { name: /Keep|Kept/ }))
    await waitFor(() => expect(mock.pictures).toHaveLength(1))
  })

  it('does not replace an unkept picture it cannot keep', async () => {
    const first = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    first.unmount()
    server.use(keepFails)
    openApp('/?picture=2')
    expect(await screen.findByText(/it was not replaced/)).toBeInTheDocument()
    expect(strokes()).toHaveLength(1)
  })

  it('does not lose a picture to a server that cannot change it', async () => {
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(mock.pictures).toHaveLength(3))
    server.use(changeFails)
    draw(picture(), [100, 300], [200, 320])
    await user.click(await screen.findByRole('button', { name: /Keep|Kept/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The picture is still here.')
    expect(mock.pictures).toHaveLength(3)
  })

  it('says when the browser will not hold the picture', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    openApp('/')
    expect(screen.getByRole('alert')).toHaveTextContent('cannot hold the picture')
  })
  it('opens a picture straight onto a blank sheet', async () => {
    openApp('/?picture=1')
    expect(await screen.findByRole('img', { name: 'My picture, 1 mark' })).toBeInTheDocument()
    expect(mock.pictures).toHaveLength(2)
  })

  it('says when saving the file fails', async () => {
    URL.createObjectURL = vi.fn(() => {
      throw new Error('No room for the file.')
    })
    const { user } = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    await user.click(screen.getByRole('button', { name: 'Save image' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The picture is still here.')
  })
  it('keeps the held sheet once when React runs effects twice, as it does in development', async () => {
    const first = openApp('/')
    draw(picture(), [100, 100], [200, 120])
    first.unmount()
    renderWithStrata(
      <StrictMode>
        <DrawScreen />
      </StrictMode>,
      { route: '/?picture=2' },
    )
    expect(await screen.findByRole('img', { name: 'My picture, 1 mark' })).toBeInTheDocument()
    expect(mock.pictures).toHaveLength(3)
  })
})
