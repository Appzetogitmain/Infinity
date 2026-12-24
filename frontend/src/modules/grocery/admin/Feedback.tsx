import { useCallback, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, MessageSquare, Star, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { feedbackListSchema, type Feedback } from '@shared/contracts/grocery/voice'
import { downloadCsv } from '../../../admin/exports'
import { Cell, control, ExportButton, Field, IconButton, Pill, SearchBox, StatCards, TableCard, Toolbar, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { Filters, queryOf, useNewest } from './desk'
import { ActionError, api, dateTime, Two, useAction } from './parts'

const roles: Record<Feedback['role'], string> = { customer: 'Customer', partner: 'Seller', driver: 'Delivery partner' }
const noFilters = { from: '', to: '', rating: '', role: '' }
const contact = (row: Feedback) => row.email || row.phone
const Rating = ({ value }: { value: number }) => (
  <Pill tone={value >= 4 ? 'green' : value === 3 ? 'amber' : 'red'}>
    <Star className="size-3" /> {value} / 5
  </Pill>
)

export function FeedbackPage() {
  const [filters, setFilters] = useState(noFilters)
  const [text, setText] = useState('')
  const { from, to } = filters
  // The server refuses an end before the start. It also happens for a moment while a year is being typed.
  const isWrong = Boolean(from && to && to < from)
  const query = queryOf({ ...filters, to: isWrong ? '' : to })
  const fetchFeedback = useCallback(() => api(`/feedback?${query}`, feedbackListSchema), [query])
  const state = useNewest(fetchFeedback)
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<Feedback>()
  const wanted = text.trim().toLowerCase()
  const rows = (state.data?.feedback ?? []).filter((row) => `${row.name} ${row.email} ${row.phone}`.toLowerCase().includes(wanted))
  const { shown, start, pager } = usePager(rows)
  const stats = state.data?.stats
  const set = (name: keyof typeof noFilters) => (e: { target: { value: string } }) => setFilters({ ...filters, [name]: e.target.value })
  const remove = (row: Feedback) => {
    if (!window.confirm('Delete this feedback? It cannot be brought back.')) return
    void run(async () => {
      await api(`/feedback/${row.id}`, z.null(), { method: 'DELETE' })
      await state.reload()
    })
  }

  return (
    <>
      <Filters
        note={isWrong && 'The end date is before the start date, so it is not used.'}
        onReset={() => {
          setFilters(noFilters)
          setText('')
        }}
      >
        <Field label="From Date">
          <input type="date" max="9999-12-31" value={from} onChange={set('from')} className={control} />
        </Field>
        <Field label="To Date">
          <input type="date" max="9999-12-31" value={to} onChange={set('to')} className={control} />
        </Field>
        <Field label="Rating">
          <select value={filters.rating} onChange={set('rating')} className={control}>
            <option value="">All Ratings</option>
            {[5, 4, 3, 2, 1].map((rating) => (
              <option key={rating} value={rating}>
                {rating} / 5
              </option>
            ))}
          </select>
        </Field>
        <Field label="App">
          <select value={filters.role} onChange={set('role')} className={control}>
            <option value="">All Apps</option>
            {Object.entries(roles).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </Filters>
      <StatCards
        stats={[
          { label: 'Total Feedback', value: stats?.total ?? 0, icon: MessageSquare },
          { label: 'Average Rating', value: stats?.total ? stats.average.toFixed(1) : '0', icon: Star, tone: 'amber' },
          { label: 'Min Rating', value: stats?.lowest ?? 0, icon: ArrowDown, tone: 'red' },
          { label: 'Max Rating', value: stats?.highest ?? 0, icon: ArrowUp, tone: 'green' },
        ]}
      />
      <Toolbar note={`Feedback List (${rows.length})${stats && stats.total > 500 ? '. Only the newest 500 are listed: choose dates for the others.' : ''}`}>
        <SearchBox value={text} onChange={setText} label="Search name, email or phone" />
        <ExportButton
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              'grocery-feedback',
              ['User Name', 'Email', 'Phone', 'Rating', 'Experience', 'App', 'Category', 'Date'],
              rows.map((row) => [row.name, row.email, row.phone, row.rating, row.comment, roles[row.role], row.category, dateTime(row.createdAt)])
            )
          }
        />
      </Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {() => (
          <TableCard columns={['SI', 'User', 'Rating', 'Experience', 'App', 'Category', 'Date', 'Actions']} isEmpty={!rows.length} empty="No feedback found" footer={pager}>
            {shown.map((row, index) => (
              <tr key={row.id} className="hover:bg-slate-50/80">
                <Cell>{start + index + 1}</Cell>
                <Cell>
                  <Two top={row.name || 'No name yet'} bottom={contact(row)} />
                </Cell>
                <Cell>
                  <Rating value={row.rating} />
                </Cell>
                <Cell className="max-w-72">
                  <span className="line-clamp-2">{row.comment || '—'}</span>
                </Cell>
                <Cell>{roles[row.role]}</Cell>
                <Cell>{row.category || '—'}</Cell>
                <Cell className="whitespace-nowrap">{dateTime(row.createdAt)}</Cell>
                <Cell className="whitespace-nowrap">
                  <IconButton icon={Eye} label="View Details" onClick={() => setOpen(row)} />
                  <IconButton icon={Trash2} label="Delete" tone="red" disabled={busy} onClick={() => remove(row)} />
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {open && (
        <Window title="Feedback Details" onClose={() => setOpen(undefined)}>
          <dl className="grid grid-cols-2 gap-4">
            {[
              ['User Name', open.name || 'No name yet'],
              ['Rating', `${open.rating} / 5`],
              ['Email', open.email || '—'],
              ['Phone', open.phone || '—'],
              ['App', roles[open.role]],
              ['Category', open.category || '—'],
              ['Date', dateTime(open.createdAt)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-semibold text-slate-500">{label}</dt>
                <dd className="mt-1 break-words text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
          <div>
            <p className="text-xs font-semibold text-slate-500">Experience</p>
            <p className="mt-1 break-words whitespace-pre-wrap text-slate-900">{open.comment || 'No comment'}</p>
          </div>
        </Window>
      )}
    </>
  )
}
