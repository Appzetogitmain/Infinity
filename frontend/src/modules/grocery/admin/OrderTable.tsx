import { useCallback, useState, type ReactNode } from 'react'
import { Eye, Printer, RefreshCw } from 'lucide-react'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import { orderPageSchema, type DeskList } from '@shared/contracts/grocery/admin-desk'
import { LIST_CAP } from '@shared/contracts/grocery/reports'
import { downloadCsv } from '../../../admin/exports'
import { Cell, ExportButton, IconButton, plainButton, SearchBox, TableCard, Toolbar } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { joinQuery, queryOf, ServerPager, useNewest, useSettled } from './desk'
import { OrderDetail, printOrder } from './OrderDetail'
import { ActionError, api, dateTime, useAction, type Column } from './parts'

type Order = GroceryOrderDto
export type OrderColumn = Column<Order>
/** Runs a change, keeps its error for the page, and loads the list again. */
export type RunChange = (action: () => Promise<unknown>) => void

const plain = (column: OrderColumn, order: Order) => {
  const value = column.text ? column.text(order) : column.show(order)
  return typeof value === 'string' || typeof value === 'number' ? value : ''
}

/** Orders of one list, one page at a time. The search, the filters and the pages are the server's. */
export function OrderTable({
  list,
  filters = '',
  columns,
  file,
  note,
  tools,
  size = 20,
  search: searchLabel = 'Search order, customer or seller',
  actions,
}: {
  list: DeskList
  /** Such as "from=2026-12-01&storeId=...". */
  filters?: string
  columns: OrderColumn[]
  /** The name of the exported file, without ".csv". */
  file: string
  note?: ReactNode
  tools?: ReactNode
  size?: number
  search?: string
  /** More buttons in a row, before "View" and "Print". */
  actions?: (order: Order, run: RunChange, busy: boolean) => ReactNode
}) {
  const [text, setText] = useState('')
  const search = useSettled(text)
  const query = joinQuery(queryOf({ list, search }), filters)
  // Another search or filter starts at the first page again.
  const [place, setPlace] = useState({ query, page: 1 })
  const page = place.query === query ? place.page : 1
  const fetchPage = useCallback(() => api(`/lists/orders?${query}&page=${page}&limit=${size}`, orderPageSchema), [query, page, size])
  const state = useNewest(fetchPage)
  const [open, setOpen] = useState<Order>()
  const { run, busy, error } = useAction()
  const runChange: RunChange = (action) =>
    void run(async () => {
      try {
        await action()
      } finally {
        // Also after a refusal: someone else may have changed the order first.
        await state.reload()
      }
    })

  const exported = columns.filter((column) => column.text !== false)
  const exportRows = () =>
    void run(async () => {
      const { orders } = await api(`/lists/orders?${query}&page=1&limit=${LIST_CAP}`, orderPageSchema)
      downloadCsv(file, exported.map((column) => column.label), orders.map((order) => exported.map((column) => plain(column, order))))
    })
  const total = state.data?.total ?? 0

  return (
    <div className="space-y-6">
      <Toolbar note={note}>
        <SearchBox value={text} onChange={setText} label={searchLabel} />
        {tools}
        <ExportButton disabled={!total || busy} onClick={exportRows} />
        <button type="button" className={plainButton} onClick={() => void state.reload()}>
          <RefreshCw className="size-4" /> Refresh
        </button>
      </Toolbar>
      {total > LIST_CAP && <p className="text-sm text-slate-500">Export saves the newest {LIST_CAP} orders. Choose dates for the others.</p>}
      <ActionError error={error} />
      <LoadState {...state}>
        {({ orders }) => (
          <TableCard
            columns={['SI', ...columns.map((column) => column.label), { label: 'Actions', className: 'text-center' }]}
            isEmpty={!orders.length}
            empty="No Data Found"
            emptyNote="There are no orders matching your criteria"
            footer={<ServerPager page={page} size={size} total={total} noun="orders" onPage={(next) => setPlace({ query, page: next })} />}
          >
            {orders.map((order, index) => (
              <tr key={order.id} className="align-top hover:bg-slate-50/80">
                <Cell>{(page - 1) * size + index + 1}</Cell>
                {columns.map((column) => (
                  <Cell key={column.label}>{column.show(order)}</Cell>
                ))}
                <Cell>
                  <div className="flex items-center justify-center gap-1">
                    {actions?.(order, runChange, busy)}
                    <IconButton icon={Eye} label="View Details" onClick={() => setOpen(order)} />
                    <IconButton icon={Printer} label="Print Order" tone="grey" disabled={busy} onClick={() => void run(() => printOrder(order))} />
                  </div>
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {open && (
        <OrderDetail
          order={open}
          onClose={() => setOpen(undefined)}
          onChanged={(order) => {
            setOpen(order)
            return state.reload()
          }}
        />
      )}
    </div>
  )
}

/* ---------- Columns that more than one page shows ---------- */

export const base = {
  number: { label: 'Order ID', show: (o) => <span className="font-medium whitespace-nowrap text-slate-900">{o.number}</span>, text: (o) => o.number },
  date: { label: 'Order Date', show: (o) => <span className="whitespace-nowrap">{dateTime(o.createdAt)}</span>, text: (o) => dateTime(o.createdAt) },
  store: { label: 'Seller', show: (o) => o.store.name },
  customerName: { label: 'Customer Name', show: (o) => o.customer.name },
} satisfies Record<string, OrderColumn>
