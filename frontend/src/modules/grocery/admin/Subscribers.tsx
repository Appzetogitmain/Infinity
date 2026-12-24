import { useCallback, useState } from 'react'
import { subscriberListSchema, type subscriberSorts } from '@shared/contracts/grocery/voice'
import { downloadCsv } from '../../../admin/exports'
import { Cell, control, ExportButton, Field, SearchBox, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { Filters, queryOf, useNewest, useSettled } from './desk'
import { api, dateTime } from './parts'

const sorts: Record<(typeof subscriberSorts)[number], string> = {
  date_desc: 'Newest first',
  date_asc: 'Oldest first',
  email_asc: 'Email: A to Z',
  email_desc: 'Email: Z to A',
}
const noFilters = { on: '', sort: 'date_desc', first: '' }

/** People who left their email for news about Grocery. */
export function SubscribersPage() {
  const [filters, setFilters] = useState(noFilters)
  const [text, setText] = useState('')
  const search = useSettled(text)
  const query = queryOf({ ...filters, search })
  const fetchSubscribers = useCallback(() => api(`/subscribers?${query}`, subscriberListSchema), [query])
  const state = useNewest(fetchSubscribers)
  const rows = state.data?.subscribers ?? []
  const { shown, start, pager } = usePager(rows)
  const set = (name: keyof typeof noFilters) => (e: { target: { value: string } }) => setFilters({ ...filters, [name]: e.target.value })
  return (
    <>
      <Filters
        onReset={() => {
          setFilters(noFilters)
          setText('')
        }}
      >
        <Field label="Subscription Date">
          <input type="date" max="9999-12-31" value={filters.on} onChange={set('on')} className={control} />
        </Field>
        <Field label="Sort By">
          <select value={filters.sort} onChange={set('sort')} className={control}>
            {Object.entries(sorts).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Choose First">
          <select value={filters.first} onChange={set('first')} className={control}>
            <option value="">All</option>
            {[10, 50, 100, 500].map((first) => (
              <option key={first}>{first}</option>
            ))}
          </select>
        </Field>
      </Filters>
      <Toolbar note={`Mail List (${(state.data?.total ?? 0).toLocaleString('en-IN')})`}>
        <SearchBox value={text} onChange={setText} label="Search email" />
        <ExportButton
          disabled={!rows.length}
          onClick={() => downloadCsv('grocery-subscribers', ['Email', 'Created At'], rows.map((row) => [row.email, dateTime(row.createdAt)]))}
        />
      </Toolbar>
      <LoadState {...state}>
        {() => (
          <TableCard columns={['SI', 'Email', 'Created At']} isEmpty={!rows.length} empty="No subscribers found" footer={pager}>
            {shown.map((row, index) => (
              <tr key={row.id} className="hover:bg-slate-50/80">
                <Cell>{start + index + 1}</Cell>
                <Cell className="font-medium text-slate-900">{row.email}</Cell>
                <Cell>{dateTime(row.createdAt)}</Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
    </>
  )
}
