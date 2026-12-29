import { useState } from "react"
import { Link, NavLink } from "react-router-dom"
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react"
import logo from "../../admin/infinity-logo.webp"
import { useLogo } from "../../shell/brand"
import { searchMenu } from "../menu"

// The header and rows look the same as in admin/AdminSidebar.tsx.
const row = "flex h-9 items-center gap-2.5 rounded-lg border px-2.5 text-base font-bold focus-visible:outline-2 focus-visible:outline-white"

export default function DeveloperSidebar({ brand, open, collapsed, onClose, onToggleCollapse }) {
  const [query, setQuery] = useState("")
  const uploaded = useLogo()
  const narrow = collapsed && !open // the mobile drawer is always full width
  const groups = searchMenu(narrow ? "" : query)
  const name = `${brand.name} Developer`

  return (
    <aside
      className={`fixed left-0 top-0 z-[70] flex h-[100dvh] w-[min(20rem,calc(100vw-1.5rem))] flex-col overflow-hidden border-r border-neutral-700/60 bg-black text-white transition-all duration-300 ease-in-out [font-family:Poppins,ui-sans-serif,system-ui,sans-serif] lg:z-40 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "lg:w-20" : "lg:w-80"}`}
    >
      <div className="shrink-0 border-b border-neutral-700/60 p-3">
        <div className={`flex items-center ${narrow ? "flex-col gap-2" : "mb-3 justify-between"}`}>
          <Link to="/developer" onClick={onClose} title={name} className={`flex min-w-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-white ${narrow ? "" : "flex-1"}`}>
            <img src={uploaded || logo} alt="" className="max-h-11 w-11 shrink-0 object-contain" />
            {!narrow && (
              <span className="min-w-0 flex-1 text-center">
                <span className="block truncate text-xl font-extrabold leading-tight tracking-tight">{name}</span>
                <span className="block truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">Control panel</span>
              </span>
            )}
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden rounded-lg p-1.5 text-neutral-300 hover:bg-[#111111] hover:text-white lg:inline-flex"
            >
              {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
            <button type="button" onClick={onClose} aria-label="Close menu" className="lg:hidden">
              <X size={20} />
            </button>
          </div>
        </div>
        {!narrow && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-300" />
            <input
              aria-label="Search menu"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Menu..."
              autoComplete="off"
              spellCheck={false}
              className={`h-10 w-full rounded-lg border border-[#262626] bg-[#111111] pl-9 text-sm text-white placeholder:text-neutral-400 focus:border-white/40 focus:outline-none focus:ring-2 focus:ring-white/40 ${query ? "pr-9" : "pr-3"}`}
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-300 hover:text-white">
                <X size={16} />
              </button>
            )}
          </div>
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 pb-6 pt-3 [font-family:-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,sans-serif] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {!groups.length && (
          <div className="px-3 py-12">
            <p className="text-sm font-medium text-neutral-100">No menu items found</p>
            <p className="mt-2 text-sm text-neutral-300">Try a different search term</p>
          </div>
        )}
        {groups.map((group, i) => (
          <div key={group.section || "top"} className={i > 0 ? "mt-4 border-t border-neutral-800/60 pt-4" : ""}>
            {group.section && !narrow && <p className="mb-2 px-3 py-2 text-base font-semibold text-neutral-300">{group.section}</p>}
            <div className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={onClose}
                  title={label}
                  className={({ isActive }) => `${row} ${isActive ? "border-white/15 bg-white/10 text-white" : "border-transparent text-neutral-100 hover:bg-white/5"} ${narrow ? "justify-center" : ""}`}
                >
                  {({ isActive }) => (
                    <>
                      <Icon size={16} className={`shrink-0 ${isActive ? "text-white" : "text-neutral-300"}`} />
                      {!narrow && <span className="truncate">{label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      {/* Ends the list cleanly above the bottom edge. */}
      <div aria-hidden="true" className="pointer-events-none relative z-10 -mt-6 h-6 shrink-0 bg-black" />
    </aside>
  )
}
