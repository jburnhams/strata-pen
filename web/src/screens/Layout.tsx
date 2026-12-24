// The frame of every screen but the drawing sheet itself (which fills the window): product name, side nav
// (a scrolling row on phones) and the main region, from Strata's AppShell.
import { Images, ListChecks, Palette, PenLine, PenTool, Server, Settings, Sparkles } from 'lucide-react'
import { Outlet } from 'react-router'
import { AppShell, type NavItem } from 'strata-react'

export const nav: NavItem[] = [
  { to: '/', label: 'Draw', icon: Palette, end: true },
  { to: '/pictures', label: 'My pictures', icon: Images },
  { to: '/worksheet', label: 'Worksheet', icon: ListChecks },
  { to: '/exercises', label: 'Trace and colour', icon: PenTool },
  { to: '/guess', label: 'Guess my drawing', icon: Sparkles },
  { to: '/write', label: 'Write', icon: PenLine },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/system', label: 'System', icon: Server },
]

export const product = 'Strata Pen'

export function Layout() {
  return (
    <AppShell product={product} nav={nav}>
      <div className="grid max-w-5xl grid-cols-1 gap-8 pb-16">
        <Outlet />
      </div>
    </AppShell>
  )
}
