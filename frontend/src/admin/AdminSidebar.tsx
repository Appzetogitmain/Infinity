import { Boxes, ChevronDown, ChevronLeft, ChevronRight, Search, Settings, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { groups, links, moduleTabs, type AdminLink } from './menu'
import { moduleAdmins, pathOf } from './modules'

type Props = {
  modules: { id: string; name: string }[]
  open: boolean
  collapsed: boolean
  onClose: () => void
  onToggleCollapse: () => void
}

const row =
  'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-white'
const idle = 'text-neutral-100 hover:bg-[#111111] hover:text-white'

export function AdminSidebar({ modules, open, collapsed, onClose, onToggleCollapse }: Props) {
  const { pathname } = useLocation()
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const narrow = collapsed && !open
  const activeModule = modules.find((m) => `${pathname}/`.startsWith(`${pathOf(m.id, '')}/`))
  const text = narrow ? '' : query.trim().toLowerCase()
  const matches = (label: string) => label.toLowerCase().includes(text)

  const admin = activeModule && moduleAdmins[activeModule.id]
  const moduleLinks: AdminLink[] = !activeModule
    ? links
    : admin
      ? admin.links.map((l) => ({ to: pathOf(admin.id, l.slug), label: l.label, icon: l.icon }))
      : [{ to: pathOf(activeModule.id, ''), label: activeModule.name, icon: Boxes }]
  const menuGroups = !activeModule
    ? groups
    : (admin?.groups ?? []).map(({ label, icon, pages }) => ({
        label,
        icon,
        items: pages.map((p) => ({ to: pathOf(activeModule.id, p.slug), label: p.label })),
      }))
  const shownGroups = menuGroups
    .map((group) => ({
      ...group,
      items: matches(group.label) ? group.items : group.items.filter((i) => matches(i.label)),
    }))
    .filter((group) => group.items.length)

  return (
    <aside
      className={`fixed top-0 left-0 z-[70] flex h-dvh flex-col overflow-hidden border-r border-neutral-700/60 bg-black text-white transition-[translate,width] duration-200 ease-out lg:z-50 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'} ${narrow ? 'w-20' : 'w-[min(20rem,calc(100vw-1.5rem))] lg:w-80'}`}
    >
      <div className="shrink-0 border-b border-neutral-700/60 p-3">
        <div className={`mb-3 flex items-center ${narrow ? 'flex-col gap-2' : 'justify-between'}`}>
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-white/5 text-2xl ring-1 ring-white/10">
              ∞
            </span>
            {!narrow && (
              <>
                <span aria-hidden="true" className="h-9 w-px bg-neutral-700" />
                <span className="min-w-0">
                  <span className="block truncate text-base leading-tight font-bold">Infinity</span>
                  <span className="block truncate text-xs text-neutral-400">System admin</span>
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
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
          <>
            <div className="mb-3 space-y-1.5">
              <div
                aria-label="Switch admin module"
                className="grid grid-cols-4 gap-0.5 rounded-lg border border-[#262626] bg-[#111111] p-0.5"
              >
                {modules.map((module) => (
                  <Link
                    key={module.id}
                    to={`/admin/modules/${module.id}`}
                    onClick={onClose}
                    title={module.name}
                    className={`flex h-6 items-center justify-center truncate rounded px-0.5 text-[9px] font-bold tracking-wide uppercase ${module.id === activeModule?.id ? `${moduleTabs[module.id]?.color} text-white` : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}
                  >
                    {moduleTabs[module.id]?.short ?? module.name}
                  </Link>
                ))}
              </div>
              <Link
                to="/admin"
                onClick={onClose}
                className={`flex h-6 w-full items-center justify-center gap-1.5 rounded-md border text-[10px] font-bold tracking-wide uppercase ${activeModule ? 'border-red-600/50 text-red-400 hover:bg-red-600/15' : 'border-red-600 bg-red-600 text-white'}`}
              >
                <Settings size={12} /> Global
              </Link>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" />
              <input
                aria-label="Search menu"
                placeholder="Search Menu..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#262626] bg-[#111111] pr-3 pl-9 text-sm text-white placeholder:text-neutral-400 focus:border-white/40 focus:ring-2 focus:ring-white/40 focus:outline-none"
              />
            </div>
          </>
        )}
      </div>

      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pt-3 pb-6 [scrollbar-color:#ffffff29_transparent]">
        {moduleLinks
          .filter((item) => matches(item.label))
          .map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              onClick={onClose}
              title={label}
              aria-current={pathname === to ? 'page' : undefined}
              className={`${row} ${pathname === to ? 'bg-white/10 text-white' : idle} ${narrow ? 'justify-center' : ''}`}
            >
              <Icon size={16} className="shrink-0 text-neutral-300" />
              {!narrow && <span className="truncate">{label}</span>}
            </Link>
          ))}

        {shownGroups.length > 0 && (
          <div className="mt-4 space-y-0.5 border-t border-neutral-800/60 pt-4">
            {!narrow && <p className="mb-2 px-3 py-2 text-base font-semibold text-neutral-300">{activeModule?.name ?? 'Management'}</p>}
            {shownGroups.map(({ label, icon: Icon, items }) => {
              const current = items.some((item) => item.to === pathname)
              const isOpen = !narrow && (Boolean(text) || (expanded[label] ?? current))
              return (
                <div key={label}>
                  <button
                    type="button"
                    title={label}
                    aria-expanded={isOpen}
                    onClick={() => {
                      if (narrow) onToggleCollapse()
                      setExpanded({ ...expanded, [label]: !isOpen })
                    }}
                    className={`${row} w-full text-left ${idle} ${narrow ? 'justify-center' : ''}`}
                  >
                    <Icon size={16} className={`shrink-0 ${current ? 'text-white' : 'text-neutral-300'}`} />
                    {!narrow && (
                      <>
                        <span className="flex-1 truncate">{label}</span>
                        <ChevronDown size={16} className={`text-neutral-300 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
                      </>
                    )}
                  </button>
                  {isOpen && (
                    <div className="my-1 ml-5 space-y-1 pl-3">
                      {items.map((item) => {
                        const active = item.to === pathname
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            onClick={onClose}
                            aria-current={active ? 'page' : undefined}
                            className={`flex min-h-8 items-center gap-2 rounded-md px-3 py-1.5 text-base font-bold ${active ? 'bg-white/10 text-white' : idle}`}
                          >
                            <span className={`size-1.5 shrink-0 rounded-full ${active ? 'scale-125 bg-white' : 'bg-neutral-400'}`} />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </nav>
    </aside>
  )
}
