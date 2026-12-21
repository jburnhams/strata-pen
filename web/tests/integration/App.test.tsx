import { describe, expect, it } from 'vite-plus/test'
import { openApp, screen, within } from '../utils/render'

describe('the app frame', () => {
  it('opens on the sheet and moves between screens by link', async () => {
    const { user, router } = openApp('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Draw' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'My pictures' }))
    expect(router.state.location.pathname).toBe('/pictures')
    const menu = screen.getByRole('navigation', { name: 'Main' })
    expect(within(menu).getByRole('link', { name: 'My pictures' })).toHaveAttribute('aria-current', 'page')
  })

  it('says when a path has no screen, with the way back', async () => {
    const { user, router } = openApp('/old/bookmark')
    expect(screen.getByRole('heading', { level: 1, name: 'No such page' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Go to drawing' }))
    expect(router.state.location.pathname).toBe('/')
  })

  it('renders in the dark scheme', async () => {
    openApp('/pictures', { colorScheme: 'dark' })
    expect(await screen.findByRole('heading', { level: 1, name: 'My pictures' })).toBeInTheDocument()
    expect(document.documentElement).toHaveClass('dark')
  })
})
