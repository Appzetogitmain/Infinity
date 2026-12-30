import { Download, MapPin, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import modules from '@shared/contracts/modules.json'
import { AdminComingSoon } from './ComingSoon'
import type { ModulePageSpec } from './moduleAdmin'
import { movedPages } from './movedPages'
import { moduleAdmins, modulePages } from './modules'
import { AdminPage, EmptyState } from './ui'

const split = (list?: string) => list?.split(';') ?? []
const control = 'h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm outline-none focus:border-neutral-500'
const button = 'inline-flex h-10 items-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white disabled:opacity-50'

export function ModulePage() {
  const { id = '', '*': slug = '' } = useParams()
  const name = modules.find((module) => module.id === id)?.name ?? 'Module'
  const admin = moduleAdmins[id]
  const page = admin && modulePages(admin).find((item) => item.slug === slug)
  const moved = movedPages[`${id}/${slug}`]
  if (moved) return <Navigate to={moved} replace />
  if (!page) return <AdminComingSoon eyebrow="Module" title={name} />
  if (page.Content) {
    if (page.bare) return <page.Content key={page.to} />
    return (
      <AdminPage key={page.to} eyebrow={name} title={page.label} noHeading={page.noHeading || page.label === 'Dashboard'}>
        <page.Content />
      </AdminPage>
    )
  }
  // Keyed so tabs and search start fresh on every page.
  return <Screen key={`${id}/${slug}`} eyebrow={name} page={page} />
}

function Screen({ eyebrow, page }: { eyebrow: string; page: ModulePageSpec }) {
  const tabs = split(page.tabs)
  const columns = split(page.columns)
  const fields = split(page.fields)
  const [tab, setTab] = useState(tabs[0])
  const Icon = page.action === 'Export' ? Download : Plus
  // A settings form keeps its button at the bottom; a list has it at the top.
  const action = page.action && !fields.length && (
    <button type="button" disabled title="Needs the backend" className={button}>
      <Icon size={16} /> {page.action}
    </button>
  )

  return (
    <AdminPage eyebrow={eyebrow} title={page.label} action={action}>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        Screen only: it is not connected to a backend yet, so it shows no data and saves nothing.
      </p>

      {page.cards && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {split(page.cards).map((card) => (
            <div key={card} className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-4">
              <p className="mb-1 truncate text-[10px] font-bold tracking-[0.18em] text-neutral-500 uppercase">{card}</p>
              <p className="text-xl font-bold">—</p>
              <p className="text-[10px] text-neutral-500">Not available yet</p>
            </div>
          ))}
        </div>
      )}

      {fields.length > 0 && (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          {fields.map((field) => {
            const long = field.endsWith('*')
            const label = long ? field.slice(0, -1) : field
            return (
              <label key={field} className={`flex flex-col gap-1 text-sm font-medium ${long ? 'md:col-span-2' : ''}`}>
                {label}
                {long ? <textarea rows={5} className={`${control} h-auto py-2 font-normal`} /> : <input className={`${control} font-normal`} />}
              </label>
            )
          })}
          <div className="md:col-span-2">
            <button type="submit" disabled title="Needs the backend" className={button}>
              {page.action}
            </button>
          </div>
        </form>
      )}

      {columns.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className={tabs.length ? 'flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1' : 'hidden'}>
              {tabs.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={item === tab}
                  onClick={() => setTab(item)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${item === tab ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="relative ml-auto">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" />
              <input aria-label="Search" placeholder="Search..." className={`${control} w-64 pl-9`} />
            </label>
          </div>
          <div className="overflow-x-auto rounded-xl border border-neutral-200">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-neutral-50 text-[11px] tracking-wider text-neutral-500 uppercase">
                <tr>
                  {columns.map((column) => (
                    <th key={column} className="px-4 py-3 font-semibold">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
            </table>
            <p className="border-t border-neutral-100 px-4 py-12 text-center text-sm text-neutral-500">No data found.</p>
          </div>
        </div>
      )}

      {!page.cards && !fields.length && !columns.length && (
        <div className="space-y-3">
          <MapPin className="mx-auto text-neutral-400" />
          <EmptyState title="Live map" note="The map appears once location tracking is built." />
        </div>
      )}
    </AdminPage>
  )
}
