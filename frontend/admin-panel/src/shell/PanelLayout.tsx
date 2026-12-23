import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import type { Staff } from '@shared/contracts/admin'
import { IconButton } from '@shared/web-ui'
import { searchMenu, type MenuGroup } from './menu'
import type { Session } from './session'

const itemStyle = 'flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium'

/** Sidebar, header and page area of a panel, following the Aodo panel layout. */
export function PanelLayout({
  title,
  menu,
  session,
  user,
}: {
  title: string
  menu: MenuGroup[]
  session: Session
  user: Staff
}) {
  const [open, setOpen] = useState(false) // mobile drawer
  const [collapsed, setCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const narrow = collapsed && !open
  const groups = searchMenu(menu, narrow ? '' : query)

  useEffect(() => {
    document.title = title
  }, [title])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCollapsed(false)
        setOpen(true)
        requestAnimationFrame(() => search.current?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openFirst = () => {
    const first = groups[0]?.items[0]
    if (!first) return
    setQuery('')
    setOpen(false)
    void navigate(first.to)
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      {open && <div className="fixed inset-0 z-10 bg-text/50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-20 flex w-72 flex-col bg-text text-on-primary lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'} ${narrow ? 'lg:w-20' : ''}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-on-primary/10 p-3">
          {!narrow && <span className="truncate px-2 text-lg font-semibold">{title}</span>}
          <span className="hidden lg:inline-flex">
            <IconButton
              tone="inverse"
              label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </IconButton>
          </span>
          <span className="lg:hidden">
            <IconButton tone="inverse" label="Close menu" onClick={() => setOpen(false)}>
              <X size={20} />
            </IconButton>
          </span>
        </div>

        {!narrow && (
          <form
            className="border-b border-on-primary/10 p-3"
            onSubmit={(event) => {
              event.preventDefault()
              openFirst()
            }}
          >
            <input
              ref={search}
              aria-label="Search menu"
              placeholder="Search menu (Ctrl+K)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-on-primary/20 bg-on-primary/5 px-3 text-sm placeholder:text-on-primary/60 focus-visible:outline-2 focus-visible:outline-on-primary"
            />
          </form>
        )}

        <nav className="min-h-0 flex-1 overflow-y-auto p-3">
          {!groups.length && <p className="p-3 text-sm">No menu items found.</p>}
          {groups.map((group) => (
            <div key={group.section ?? 'top'} className="mb-4">
              {group.section && !narrow && (
                <p className="px-3 py-1 text-xs font-semibold tracking-wide text-on-primary/60 uppercase">
                  {group.section}
                </p>
              )}
              {group.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end
                  title={label}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `${itemStyle} ${isActive ? 'bg-primary' : 'hover:bg-on-primary/10'} ${narrow ? 'justify-center' : ''}`
                  }
                >
                  <Icon size={18} className="shrink-0" />
                  {!narrow && <span className="truncate">{label}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2">
          <span className="lg:invisible">
            <IconButton label="Open menu" onClick={() => setOpen(true)}>
              <Menu size={22} />
            </IconButton>
          </span>
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0 text-right">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-text-muted">{user.email}</p>
            </div>
            <IconButton label="Log out" onClick={() => void session.logout()}>
              <LogOut size={20} />
            </IconButton>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
