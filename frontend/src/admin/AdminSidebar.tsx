import { Boxes, ChevronDown, ChevronLeft, ChevronRight, Search, Settings, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { links, moduleColours, moduleNames, sections, type AdminGroup, type AdminLink } from './menu'
import type { ModuleAdmin } from './moduleAdmin'
import { moduleAdmins, pathOf } from './modules'

type Props = {
  modules: { id: string; name: string }[]
  open: boolean
  collapsed: boolean
  onClose: () => void
  onToggleCollapse: () => void
}

type Entry = AdminLink | AdminGroup
type Section = { heading: string; entries: Entry[] }

/** A module's menu under its headings. Without headings: its buttons, then one section named after it. */
function moduleSections(admin: ModuleAdmin, name: string): Section[] {
  const top: AdminLink[] = admin.links.map((l) => ({ to: pathOf(admin.id, l.slug), label: l.label, icon: l.icon }))
  const folders: AdminGroup[] = admin.groups.map(({ label, icon, pages }) => ({
    label,
    icon,
    items: pages.map((p) => ({ to: pathOf(admin.id, p.slug), label: p.label })),
  }))
  if (!admin.headings) {
    const groups = admin.listGroups
      ? folders.map((folder) => ({ heading: folder.label, entries: [{ ...folder, listed: true }] }))
      : [{ heading: name, entries: folders }]
    return [{ heading: '', entries: top }, ...groups]
  }

  const all: Entry[] = [...top, ...folders]
  const listed = admin.headings.flatMap(([, labels]) => labels)
  const sections = admin.headings.map(([heading, labels]) => ({
    heading,
    entries: labels.flatMap((label) => all.filter((entry) => entry.label === label)),
  }))
  // Anything not listed goes under the last heading, so a new menu item never disappears.
  sections.at(-1)?.entries.push(...all.filter((entry) => !listed.includes(entry.label)))
  return sections
}

/** The module last opened, so the box in Global leads back to it. */
const LAST_MODULE = 'infinity.admin.module'

const row =
  'flex h-9 items-center gap-2.5 rounded-lg border px-2.5 text-base font-bold focus-visible:outline-2 focus-visible:outline-white'

export function AdminSidebar({ modules, open, collapsed, onClose, onToggleCollapse }: Props) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  // The group last opened or closed, and the page it was done on. One group is open at a time.
  const [choice, setChoice] = useState<{ label: string; path: string }>()
  const narrow = collapsed && !open
  const activeModule = modules.find((m) => `${pathname}/`.startsWith(`${pathOf(m.id, '')}/`))
  const brand = activeModule ? `Infinity ${moduleNames[activeModule.id] ?? activeModule.name}` : 'Infinity'
  const text = narrow ? '' : query.trim().toLowerCase()
  const matches = (label: string) => label.toLowerCase().includes(text)

  const [lastId, setLastId] = useState(() => localStorage.getItem(LAST_MODULE))
  const activeId = activeModule?.id
  if (activeId && activeId !== lastId) setLastId(activeId)
  useEffect(() => {
    if (lastId) localStorage.setItem(LAST_MODULE, lastId)
  }, [lastId])
  /** What the box shows: the module that is open, or in Global the one to go back to. */
  const boxModule = activeModule ?? modules.find((m) => m.id === lastId) ?? modules[0]
  const openModule = (id: string) => {
    void navigate(pathOf(id, ''))
    onClose()
  }

  const admin = activeModule && moduleAdmins[activeModule.id]
  const menu: Section[] = !activeModule
    ? [{ heading: '', entries: links }, ...sections.map((section) => ({ heading: section.heading, entries: section.links }))]
    : admin
      ? moduleSections(admin, activeModule.name)
      : [{ heading: '', entries: [{ to: pathOf(activeModule.id, ''), label: activeModule.name, icon: Boxes }] }]

  const shown = menu
    .map(({ heading, entries }) => ({
      heading,
      entries: entries.flatMap((entry): Entry[] => {
        if (matches(entry.label)) return [entry]
        if (!('items' in entry)) return []
        const items = entry.items.filter((item) => matches(item.label))
        return items.length ? [{ ...entry, items }] : []
      }),
    }))
    .filter((section) => section.entries.length)

  const holds = (group: AdminGroup) => group.items.some((item) => item.to === pathname)
  const folders = menu.flatMap((section) => section.entries).filter((entry) => 'items' in entry)
  // The last choice stands on the same page, or while its group still holds the page shown.
  const keep = choice && (choice.path === pathname || folders.some((g) => g.label === choice.label && holds(g)))
  const openGroup = keep ? choice.label : folders.find(holds)?.label

  const renderLink = ({ to, label, icon: Icon }: AdminLink) => {
    const active = pathname === to
    return (
      <Link
        key={label}
        to={to}
        onClick={onClose}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={`${row} ${active ? 'border-white/15 bg-white/10 text-white' : 'border-transparent text-neutral-100 hover:bg-white/5'} ${narrow ? 'justify-center' : ''}`}
      >
        <Icon size={16} className={`shrink-0 ${active ? 'text-white' : 'text-neutral-300'}`} />
        {!narrow && <span className="truncate">{label}</span>}
      </Link>
    )
  }

  const renderGroup = (group: AdminGroup) => {
    const { label, icon: Icon, items } = group
    const current = holds(group)
    const isOpen = !narrow && (group.listed || Boolean(text) || openGroup === label)
    return (
      <div key={label}>
        {(narrow || !group.listed) && (
          <button
            type="button"
            title={label}
            aria-expanded={isOpen}
            onClick={() => {
              if (narrow) onToggleCollapse()
              setChoice({ label: isOpen ? '' : label, path: pathname })
            }}
            className={`${row} w-full border-transparent text-left hover:bg-[#111111] ${current ? 'text-white' : 'text-neutral-100'} ${narrow ? 'justify-center' : ''}`}
          >
            <Icon size={16} className={`shrink-0 ${current ? 'text-white' : 'text-neutral-300'}`} />
            {!narrow && (
              <>
                <span className="flex-1 truncate">{label}</span>
                <ChevronDown size={16} className={`shrink-0 text-neutral-300 ${isOpen ? '' : '-rotate-90'}`} />
              </>
            )}
          </button>
        )}
        {isOpen && (
          <div className={group.listed ? 'ml-2.5 space-y-0.5' : 'my-1 ml-5 space-y-1 pl-3'}>
            {items.map((item) => {
              const active = item.to === pathname
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => {
                    // The page shown now, not item.to: the route changes a render later than this.
                    setChoice({ label, path: pathname })
                    onClose()
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-8 items-center gap-2 rounded-md px-3 py-1.5 text-base font-bold ${active ? 'bg-white/10 text-white' : 'text-neutral-100 hover:bg-[#111111] hover:text-white'}`}
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${active ? 'scale-125 bg-white' : 'bg-neutral-400'}`} />
                  <span className="flex-1 truncate">{item.label}</span>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <aside
      className={`fixed top-0 left-0 z-[70] flex h-dvh flex-col overflow-hidden border-r border-neutral-700/60 bg-black text-white transition-[translate,width] duration-200 ease-out lg:z-50 lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'} ${narrow ? 'w-20' : 'w-[min(20rem,calc(100vw-1.5rem))] lg:w-80'}`}
    >
      <div className="shrink-0 border-b border-neutral-700/60 p-3">
        <div className={`mb-3 flex items-center ${narrow ? 'flex-col gap-2' : 'justify-between'}`}>
          <div className="flex min-w-0 items-center gap-3">
            <span className={`flex shrink-0 items-center justify-center rounded-lg text-2xl ${narrow ? 'size-10 bg-white/5 ring-1 ring-white/10' : 'size-12'}`}>
              ∞
            </span>
            {!narrow && (
              <>
                <span aria-hidden="true" className="h-9 w-px bg-neutral-700" />
                <span className="min-w-0">
                  <span className="block truncate text-base leading-tight font-bold">{brand}</span>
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

        {narrow ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Switch admin module"
            title="Switch admin module"
            className="flex h-10 w-full items-center justify-center rounded-lg border border-[#262626] bg-[#111111] text-neutral-300 hover:text-white"
          >
            <Settings size={16} />
          </button>
        ) : (
          <>
            {/* The modules, each in its own colour. "Global" is the button below. */}
            {boxModule && (
              <div className={`relative mb-2 flex h-7 rounded-md border text-xs font-bold ${moduleColours[boxModule.id] ?? 'border-neutral-600 bg-neutral-600 text-white'}`}>
                <Settings className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                {!activeModule && (
                  <button type="button" onClick={() => openModule(boxModule.id)} className="min-w-0 flex-1 truncate pl-8 text-left">
                    {moduleNames[boxModule.id] ?? boxModule.name}
                  </button>
                )}
                {/* In a module the whole box is the list. In Global only the arrow is, and the name opens the last module. */}
                <select
                  aria-label="Switch admin module"
                  value={activeModule?.id ?? ''}
                  onChange={(e) => openModule(e.target.value)}
                  className={`cursor-pointer appearance-none rounded-md bg-transparent focus:ring-2 focus:ring-white/60 focus:outline-none [&>option]:bg-[#111111] [&>option]:text-white ${activeModule ? 'w-full pr-8 pl-8' : 'w-9 text-transparent'}`}
                >
                  {!activeModule && <option value="" disabled hidden />}
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {moduleNames[m.id] ?? m.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2" />
              </div>
            )}
            <Link
              to="/admin"
              onClick={onClose}
              className={`mb-3 flex h-6 w-full items-center justify-center gap-1.5 rounded-md border text-[10px] font-bold tracking-wide uppercase ${activeModule ? 'border-red-600/50 text-red-400 hover:bg-red-600/15 hover:text-red-300' : 'border-red-600 bg-red-600 text-white shadow-[0_3px_8px_rgba(0,0,0,0.25)]'}`}
            >
              <Settings size={12} /> Global
            </Link>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-300" />
              <input
                aria-label="Search menu"
                placeholder="Search Menu..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={`h-10 w-full rounded-lg border border-[#262626] bg-[#111111] pl-9 text-sm text-white placeholder:text-neutral-400 focus:border-white/40 focus:ring-2 focus:ring-white/40 focus:outline-none ${query ? 'pr-9' : 'pr-3'}`}
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-neutral-300 hover:text-white"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 pt-3 pb-6 [font-family:-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,sans-serif] [scrollbar-color:#ffffff29_transparent] [scrollbar-width:thin]">
        {!shown.length && (
          <div className="px-3 py-12">
            <p className="text-sm font-medium text-neutral-100">No menu items found</p>
            <p className="mt-2 text-sm text-neutral-300">Try a different search term</p>
          </div>
        )}
        {shown.map(({ heading, entries }, index) => (
          <div key={heading || 'top'} className={index ? 'mt-4 border-t border-neutral-800/60 pt-4' : ''}>
            {!narrow && heading && <p className="mb-2 px-3 py-2 text-base font-semibold text-neutral-300">{heading}</p>}
            <div className="space-y-0.5">
              {entries.map((entry) => ('items' in entry ? renderGroup(entry) : renderLink(entry)))}
            </div>
          </div>
        ))}
      </nav>
      {/* Ends the list cleanly above the bottom edge, as in the Aodo sidebar. */}
      <div aria-hidden="true" className="pointer-events-none relative z-10 -mt-6 h-6 shrink-0 bg-black" />
    </aside>
  )
}
