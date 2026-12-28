import { Search } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import {
  supportStatuses,
  supportSummarySchema,
  supportTicketSchema,
  type SupportKind,
  type SupportStatus,
  type SupportTicketDto,
} from '@shared/contracts/support'
import allModules from '@shared/contracts/modules.json'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { EmptyState } from '../ui'
import { api, Badge, control, dateTime, smallButton, words } from './parts'
import { TicketPanel } from './Ticket'

const LIMIT = 100
const moduleName = (id: string) => allModules.find((one) => one.id === id)?.name ?? (id || 'Whole app')
const listSchema = z.array(supportTicketSchema)

export type SupportTicketsProps = {
  /** A module id such as "food". "" is what people sent about the whole app. None: every module, with a filter. */
  module?: string
  kind: SupportKind
  /** What the page calls these, such as "Customer Complaints". Used in the texts of the page. */
  title: string
}

/** Typing fires one request when the person pauses, not one for every letter. */
function usePaused(value: string, ms = 300) {
  const [paused, setPaused] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setPaused(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return paused
}

/**
 * The admin list of one kind of support request, for one module or for all of them, with the conversation in a side panel.
 * The same page serves support tickets, enquiries, complaints and order help: only `kind` differs.
 */
export function SupportTickets({ module: only, kind, title }: SupportTicketsProps) {
  /** "all" is every module. Only a page of all modules can change it. */
  const [chosen, setChosen] = useState(only ?? 'all')
  const inModule = chosen === 'all' ? undefined : chosen
  const [status, setStatus] = useState<SupportStatus | 'all'>('open')
  const [query, setQuery] = useState('')
  const search = usePaused(query.trim())
  const [openId, setOpenId] = useState<string>()

  const fetchPage = useCallback(async () => {
    const filter = new URLSearchParams({ kind, ...(inModule !== undefined && { module: inModule }) })
    const list = new URLSearchParams(filter)
    list.set('limit', String(LIMIT))
    if (status !== 'all') list.set('status', status)
    if (search) list.set('search', search)
    const [tickets, counts] = await Promise.all([
      api(`/tickets?${list}`, listSchema),
      api(`/summary?${filter}`, supportSummarySchema),
    ])
    return { tickets, counts }
  }, [inModule, kind, status, search])
  const state = useLoad(fetchPage)
  const { reload } = state
  const refresh = useCallback(() => void reload(), [reload])

  // An enquiry comes from the contact form and is never about an order.
  const withOrder = kind !== 'enquiry'
  const columns = ['Number', 'Opened by', ...(only === undefined ? ['Module'] : []), 'Subject', ...(withOrder ? ['Order'] : []), 'Priority', 'Status', 'Last message', '']

  return (
    <>
      <LoadState {...state}>
        {({ tickets, counts }) => {
          const total = supportStatuses.reduce((sum, item) => sum + counts[item], 0)
          const tabs = [...supportStatuses.map((item) => [item, counts[item]] as const), ['all', total] as const]
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div role="group" aria-label="Status" className="flex flex-wrap gap-1 rounded-lg bg-neutral-100 p-1">
                  {tabs.map(([item, count]) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={item === status}
                      onClick={() => setStatus(item)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium ${item === status ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
                    >
                      {words(item)} <span className="tabular-nums text-neutral-400">{count.toLocaleString('en-IN')}</span>
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {only === undefined && (
                    <select aria-label="Module" value={chosen} onChange={(e) => setChosen(e.target.value)} className={control}>
                      <option value="all">All modules</option>
                      <option value="">Whole app</option>
                      {allModules.map((one) => (
                        <option key={one.id} value={one.id}>
                          {one.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button type="button" className={smallButton} onClick={refresh}>
                    Refresh
                  </button>
                  <label className="relative">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400" />
                    <input
                      aria-label={`Search ${title}`}
                      placeholder="Number, name, phone or subject"
                      value={query}
                      maxLength={80}
                      onChange={(e) => setQuery(e.target.value)}
                      className={`${control} w-72 pl-9`}
                    />
                  </label>
                </div>
              </div>

              {tickets.length ? (
                <div className="overflow-x-auto rounded-xl border border-neutral-200">
                  <table className="w-full text-left text-sm whitespace-nowrap">
                    <thead className="bg-neutral-50 text-[11px] tracking-wider text-neutral-500 uppercase">
                      <tr>
                        {columns.map((column) => (
                          <th key={column} className="px-4 py-3 font-semibold">
                            {column || <span className="sr-only">Actions</span>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tickets.map((ticket) => (
                        <TicketRow key={ticket.id} ticket={ticket} withModule={only === undefined} withOrder={withOrder} onOpen={() => setOpenId(ticket.id)} />
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title={search ? 'Nothing matches this search.' : `No ${title.toLowerCase()} here.`}
                  note={
                    search
                      ? 'Try another word, or look under another status.'
                      : total
                        ? 'Look under another status.'
                        : 'They appear here as soon as someone writes from the app.'
                  }
                />
              )}
              {tickets.length === LIMIT && (
                <p className="text-xs text-neutral-500">
                  These are the {LIMIT} with the newest messages. Search to find an older one.
                </p>
              )}
            </div>
          )
        }}
      </LoadState>
      {openId && <TicketPanel key={openId} id={openId} onClose={() => setOpenId(undefined)} onChanged={refresh} />}
    </>
  )
}

type RowProps = { ticket: SupportTicketDto; withModule: boolean; withOrder: boolean; onOpen: () => void }

function TicketRow({ ticket, withModule, withOrder, onOpen }: RowProps) {
  const { openedBy } = ticket
  return (
    <tr className="border-t border-neutral-100 hover:bg-neutral-50">
      <td className="px-4 py-3 font-medium tabular-nums">{ticket.number}</td>
      <td className="px-4 py-3">
        <div className="font-medium">{openedBy.name || 'No name'}</div>
        <div className="text-xs text-neutral-500">
          {[openedBy.phone, openedBy.role ? words(openedBy.role) : 'Not signed in'].filter(Boolean).join(' · ')}
        </div>
      </td>
      {withModule && <td className="px-4 py-3">{moduleName(ticket.module)}</td>}
      <td className="px-4 py-3">
        <div className="max-w-xs truncate font-medium" title={ticket.subject}>
          {ticket.subject}
        </div>
        <div className="text-xs text-neutral-500">
          {[ticket.topic, ticket.subjectType && `About a ${ticket.subjectType.replaceAll('_', ' ')}`].filter(Boolean).join(' · ')}
        </div>
      </td>
      {withOrder && (
        // The order number is kept by the module, so the list shows the end of the order's id. The panel has all of it.
        <td className="px-4 py-3 text-neutral-500 tabular-nums" title={ticket.orderId ?? undefined}>
          {ticket.orderId ? `…${ticket.orderId.slice(-8)}` : '—'}
        </td>
      )}
      <td className="px-4 py-3">
        <Badge value={ticket.priority} />
      </td>
      <td className="px-4 py-3">
        <Badge value={ticket.status} />
        {ticket.assignee && <div className="mt-1 text-xs text-neutral-500">{ticket.assignee.name}</div>}
      </td>
      <td className="px-4 py-3 text-neutral-500">{dateTime(ticket.lastMessageAt)}</td>
      <td className="px-4 py-3 text-right">
        <button type="button" className={smallButton} onClick={onOpen} aria-label={`View ${ticket.number}`}>
          View
        </button>
      </td>
    </tr>
  )
}

/**
 * The page for a module's list in `admin.ts`, which holds no JSX:
 * `Content: supportPage({ module: 'food', kind: 'complaint', title: 'Customer Complaints' })`.
 * Call it once outside a component, so the page keeps its state between renders.
 */
export function supportPage(props: SupportTicketsProps) {
  const SupportPage = () => <SupportTickets {...props} />
  return SupportPage
}
