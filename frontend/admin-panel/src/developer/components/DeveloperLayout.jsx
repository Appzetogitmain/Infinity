import { useEffect, useState } from "react"
import { Outlet } from "react-router-dom"
import DeveloperHeader from "./DeveloperHeader"
import DeveloperSidebar from "./DeveloperSidebar"

const brand = { name: "Infinity", mark: "∞" }
const COLLAPSED = "developer_sidebar_collapsed"
const readCollapsed = () => {
  try { return localStorage.getItem(COLLAPSED) === "1" } catch { return false }
}

export default function DeveloperLayout({ user }) {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)

  useEffect(() => {
    document.title = "Developer Panel"
    document.documentElement.classList.add("developer-compact")
    return () => document.documentElement.classList.remove("developer-compact")
  }, [])

  const toggleCollapse = () => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSED, c ? "0" : "1") } catch { /* storage unavailable */ }
      return !c
    })
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-neutral-200 text-neutral-900">
      {open && <div className="fixed inset-0 z-[60] bg-gray-900/50 lg:hidden" onClick={() => setOpen(false)} />}
      <DeveloperSidebar brand={brand} open={open} collapsed={collapsed} onClose={() => setOpen(false)} onToggleCollapse={toggleCollapse} />
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col transition-all duration-300 ease-in-out ${collapsed ? "lg:ml-20" : "lg:ml-80"}`}>
        <DeveloperHeader brand={brand} user={user} onMenuClick={() => setOpen((o) => !o)} />
        <main className="min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden bg-neutral-100">
          <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6 lg:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
