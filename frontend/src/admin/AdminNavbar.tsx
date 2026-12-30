import { Bell, BellOff, ChevronDown, LogOut, Menu, Moon, Search, Sun } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Staff } from '@shared/contracts/admin'
import { adminSession } from '../shell/session'
import { allPages } from './menu'
import { moduleAdmins, modulePages, pathOf } from './modules'
import { lookOf } from './ModuleSwitcher'

type Props = {
  user: Staff
  modules: { id: string; name: string }[]
  /** The role of a module admin. Their search has no Global page. */
  role?: string
  onMenuClick: () => void
  /** Only for a page with a white and a dark look. */
  look?: { isDark: boolean; onToggle: () => void }
}

/** A button with a panel under it that closes on an outside click. */
function Popup({ label, trigger, className, children }: { label: string; trigger: ReactNode; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={className}>
        {trigger}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
            {children}
          </div>
        </>
      )}
    </div>
  )
}

export function AdminNavbar({ user, modules, role, onMenuClick, look: theme }: Props) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')

  const pages = [
    ...(role ? [] : allPages),
    ...modules.flatMap((m) => {
      const admin = moduleAdmins[m.id]
      if (!admin) return [{ to: pathOf(m.id, ''), label: m.name }]
      return modulePages(admin).map((p) => ({ to: p.to, label: `${m.name}: ${p.label}` }))
    }),
  ]
  const results = pages.filter((p) => p.label.toLowerCase().includes(query.trim().toLowerCase()))
  const current = pages.find((p) => p.to === pathname)?.label ?? 'Dashboard'
  // The open module shows its own icon and colour beside the page name.
  const activeModule = modules.find((m) => `${pathname}/`.startsWith(`${pathOf(m.id, '')}/`))
  const look = activeModule && lookOf(activeModule.id)
  const initials = user.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearching(true)
      }
      if (event.key === 'Escape') setSearching(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (to: string) => {
    setSearching(false)
    setQuery('')
    void navigate(to)
  }

  return (
    <header className="z-40 shrink-0 border-b border-neutral-200 bg-white shadow-sm">
      <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={onMenuClick} aria-label="Toggle navigation menu" className="flex size-9 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 lg:hidden">
            <Menu size={20} />
          </button>
          <div className="flex min-w-0 items-center gap-2.5">
            {look && (
              <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-300 ${look.box}`}>
                <look.icon size={18} />
              </span>
            )}
            <p className="hidden truncate text-sm font-medium text-slate-900 xl:block">{current}</p>
          </div>
        </div>

        <div className="mx-1 flex max-w-64 flex-1 justify-center sm:mx-4">
          <button type="button" onClick={() => setSearching(true)} aria-label="Universal search (Ctrl + K)" className="flex h-9 w-full items-center justify-between rounded-full border border-slate-300 bg-neutral-100 px-4 hover:border-slate-400 hover:bg-neutral-200">
            <span className="flex items-center gap-2.5 text-[13px] text-slate-500">
              <Search size={16} /> <span className="hidden sm:inline">Search</span>
            </span>
            <kbd className="hidden h-5 items-center rounded border border-slate-200 bg-white px-1.5 font-mono text-[11px] text-slate-500 sm:inline-flex">Ctrl+K</kbd>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {theme && (
            <button
              type="button"
              onClick={theme.onToggle}
              aria-label={theme.isDark ? 'Use the white look' : 'Use the dark look'}
              title={theme.isDark ? 'White look' : 'Dark look'}
              className="flex size-10 items-center justify-center rounded-full border border-neutral-200 bg-neutral-50 text-slate-600 hover:bg-neutral-100"
            >
              {theme.isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          )}
          <Popup
            label="Notifications"
            className="flex size-10 items-center justify-center rounded-full border border-neutral-200 bg-neutral-50 text-slate-600 hover:bg-neutral-100"
            trigger={<Bell size={16} />}
          >
            <p className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Notifications</p>
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-slate-500">
              <BellOff size={18} />
              <p className="text-sm font-medium text-slate-800">Nothing waiting for you</p>
            </div>
          </Popup>
          <div className="mx-0.5 hidden h-6 w-px bg-slate-200 sm:block" />
          <Popup
            label="Account menu"
            className="flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 hover:bg-slate-100"
            trigger={
              <>
                <span className="flex size-8 items-center justify-center rounded-full bg-slate-200 text-xs font-medium text-slate-800">{initials}</span>
                <span className="hidden text-left leading-tight md:block">
                  <span className="block max-w-32 truncate text-[13px] font-medium text-slate-900">{user.name}</span>
                  <span className="text-xs text-slate-500">{role ?? 'Super Admin'}</span>
                </span>
                <ChevronDown size={16} className="hidden text-slate-500 md:block" />
              </>
            }
          >
            <p className="truncate border-b border-slate-200 px-4 py-3 text-xs text-slate-500">{user.email}</p>
            <button type="button" onClick={() => void adminSession.logout()} className="flex w-full items-center gap-2 px-4 py-3 text-sm text-red-600 hover:bg-slate-50">
              <LogOut size={16} /> Log out
            </button>
          </Popup>
        </div>
      </div>

      {searching && (
        <div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/50 px-4 pt-24" onClick={() => setSearching(false)}>
          <div role="dialog" aria-label="Search" className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              aria-label="Search pages"
              placeholder="Search pages..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && results[0] && go(results[0].to)}
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-900"
            />
            <div className="mt-2 max-h-72 overflow-y-auto">
              {!results.length && <p className="py-6 text-center text-sm text-neutral-500">Nothing found</p>}
              {results.map((result) => (
                <button key={result.to} type="button" onClick={() => go(result.to)} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-100">
                  {result.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
