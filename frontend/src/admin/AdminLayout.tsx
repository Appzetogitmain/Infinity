import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import type { Staff } from '@shared/contracts/admin'
import { AdminNavbar } from './AdminNavbar'
import { AdminSidebar } from './AdminSidebar'
import { ThemedPage } from './pageLook'
import './night.css'

/** "light" or "dark", as it was last chosen on this computer. */
const LOOK = 'infinity.admin.look'

type Props = {
  user: Staff
  modules: { id: string; name: string }[]
  /** The role of a module admin. An Owner has none, and sees Global too. */
  role?: string
}

export function AdminLayout({ user, modules, role }: Props) {
  const [open, setOpen] = useState(false) // mobile drawer
  const [collapsed, setCollapsed] = useState(false)
  /** The open page has a white and a dark look. */
  const [isThemed, setThemed] = useState(false)
  const [isDark, setDark] = useState(() => localStorage.getItem(LOOK) !== 'light')
  const toggleLook = () => {
    localStorage.setItem(LOOK, isDark ? 'light' : 'dark')
    setDark(!isDark)
  }

  useEffect(() => {
    document.title = 'Infinity Admin'
    document.documentElement.classList.add('admin-compact')
    return () => document.documentElement.classList.remove('admin-compact')
  }, [])

  return (
    // --sidebar: how much of the screen the sidebar takes, for a window that stands over the page beside it.
    <div className={`flex h-dvh overflow-hidden bg-neutral-200 ${collapsed ? 'lg:[--sidebar:5rem]' : 'lg:[--sidebar:20rem]'}`}>
      {open && <div className="fixed inset-0 z-[60] bg-gray-900/50 lg:hidden" onClick={() => setOpen(false)} />}
      <AdminSidebar
        modules={modules}
        hasGlobal={!role}
        open={open}
        collapsed={collapsed}
        onClose={() => setOpen(false)}
        onToggleCollapse={() => setCollapsed(!collapsed)}
      />
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col transition-[margin] duration-300 ${collapsed ? 'lg:ml-20' : 'lg:ml-80'} ${isThemed && isDark ? 'night' : ''}`}>
        <AdminNavbar user={user} role={role} modules={modules} onMenuClick={() => setOpen(!open)} look={isThemed ? { isDark, onToggle: toggleLook } : undefined} />
        {/* relative: hidden inputs inside a long page would otherwise make the whole window scroll too */}
        <main className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-neutral-100 text-neutral-900">
          <ThemedPage.Provider value={{ isDark, setThemed }}>
            <Outlet />
          </ThemedPage.Provider>
        </main>
      </div>
    </div>
  )
}
