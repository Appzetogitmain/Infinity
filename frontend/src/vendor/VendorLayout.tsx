import { useEffect, useState, type ReactNode } from 'react'
import { LayoutGrid, LogOut, Menu, X, type LucideIcon } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { builtInLogo, useLogo } from '../shell/brand'
import { signOut, useVendor } from './session'

export type VendorPage = { to: string; label: string; icon: LucideIcon }

/** The menu and the top bar around the pages of one business. `children` is the page that is open. */
export function VendorLayout({ pages, business, title, top, children }: { pages: VendorPage[]; business: string; title: string; top?: ReactNode; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false) // the menu on a small screen
  const account = useVendor()
  const logo = useLogo('partnerLogoUrl')

  useEffect(() => {
    document.title = 'Infinity Vendor'
    document.documentElement.classList.add('admin-compact')
    return () => document.documentElement.classList.remove('admin-compact')
  }, [])

  return (
    <div className="flex h-dvh overflow-hidden bg-slate-100 text-slate-900">
      {isOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setIsOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-200 transition-transform lg:static lg:translate-x-0 ${isOpen ? '' : 'invisible -translate-x-full lg:visible'}`}>
        <div className="flex items-center justify-between gap-3 px-6 py-5">
          <img src={logo || builtInLogo} alt="" className="size-10 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold text-white">Infinity Vendor</p>
            <p className="text-xs text-slate-400">{business}</p>
          </div>
          <button type="button" aria-label="Close the menu" onClick={() => setIsOpen(false)} className="lg:hidden">
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          {pages.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end
              onClick={() => setIsOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${isActive ? 'bg-blue-600 text-white' : 'hover:bg-white/10'}`}
            >
              <Icon className="size-4" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4 text-sm">
          <p className="truncate font-medium text-white">{account?.name || 'Partner'}</p>
          <p className="text-xs text-slate-400">+91 {account?.phone}</p>
          <Link to="/vendor/businesses" className="mt-3 flex items-center gap-2 text-slate-300 hover:text-white">
            <LayoutGrid className="size-4" /> All businesses
          </Link>
          <button type="button" onClick={() => void signOut()} className="mt-3 flex items-center gap-2 text-slate-300 hover:text-white">
            <LogOut className="size-4" /> Log out
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <button type="button" aria-label="Open the menu" onClick={() => setIsOpen(true)} className="lg:hidden">
            <Menu className="size-5" />
          </button>
          <h1 className="min-w-40 flex-1 truncate text-lg font-bold">{title}</h1>
          {top}
        </header>
        <main className="relative min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </div>
    </div>
  )
}
