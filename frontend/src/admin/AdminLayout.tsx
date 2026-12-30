import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import type { Staff } from '@shared/contracts/admin'
import { AdminNavbar } from './AdminNavbar'
import { AdminSidebar } from './AdminSidebar'

export function AdminLayout({ user, modules }: { user: Staff; modules: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false) // mobile drawer
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    document.title = 'Infinity Admin'
    document.documentElement.classList.add('admin-compact')
    return () => document.documentElement.classList.remove('admin-compact')
  }, [])

  return (
    <div className="flex h-dvh overflow-hidden bg-neutral-200">
      {open && <div className="fixed inset-0 z-[60] bg-gray-900/50 lg:hidden" onClick={() => setOpen(false)} />}
      <AdminSidebar
        modules={modules}
        open={open}
        collapsed={collapsed}
        onClose={() => setOpen(false)}
        onToggleCollapse={() => setCollapsed(!collapsed)}
      />
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col transition-[margin] duration-300 ${collapsed ? 'lg:ml-20' : 'lg:ml-80'}`}>
        <AdminNavbar user={user} modules={modules} onMenuClick={() => setOpen(!open)} />
        {/* relative: hidden inputs inside a long page would otherwise make the whole window scroll too */}
        <main className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-neutral-100 text-neutral-900">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
