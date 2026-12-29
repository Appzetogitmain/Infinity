import { useState, type ReactNode } from 'react'
import { Banknote, Store, Wallet } from 'lucide-react'
import {
  restaurantBalancesSchema, type PayoutDirection, type RestaurantBalance,
} from '@shared/contracts/food'
import { Cell, PillTabs, SearchBox, StatCards, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { HistoryWindow, MovementWindow, RefreshButton, RowActions, type Party } from './Movement'
import { api, Note, rupees, Two } from './parts'
import { ExportMenu } from './reportParts'

export { CashReconciliationPage } from './Cash'

/** The window that is open: a new payment, or the history of one party. */
type Open = Party & { show: 'history' | { direction: PayoutDirection; limitPaise: number } }

function OpenWindow({ open: { show, ...party }, onSaved, onClose }: { open: Open; onSaved: () => void; onClose: () => void }) {
  return show === 'history' ? (
    <HistoryWindow {...party} onSaved={onSaved} onClose={onClose} />
  ) : (
    <MovementWindow {...party} {...show} onSaved={onSaved} onClose={onClose} />
  )
}

/** The table of balances, with search and pages over the rows, which are all loaded. */
function Balances<T extends { id: string; name: string; phone: string }>({ title, note, columns, rows, tabs, onRefresh, cells, line, empty }: {
  title: string
  note: ReactNode
  columns: string[]
  rows: T[]
  tabs?: ReactNode
  onRefresh: () => void
  cells: (row: T) => ReactNode[]
  /** One line of the export. Money in rupees. */
  line: (row: T) => (string | number)[]
  empty: string
}) {
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const found = rows.filter((row) => `${row.name} ${row.phone}`.toLowerCase().includes(wanted))
  const { shown, start, pager } = usePager(found)
  return (
    <>
      <Toolbar note={note}>
        <SearchBox value={query} onChange={setQuery} label="Search by name or phone" />
        <ExportMenu title={title} columns={['Name', 'Phone', ...columns.slice(1)]} disabled={!found.length} load={() => found.map(line)} />
        <RefreshButton onClick={onRefresh} />
      </Toolbar>
      {tabs}
      <TableCard columns={['SI', ...columns, 'Action']} isEmpty={!found.length} empty="No Data Found" emptyNote={rows.length ? 'Nothing matches your search.' : empty} footer={pager}>
        {shown.map((row, index) => (
          <tr key={row.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            {cells(row).map((cell, column) => (
              <Cell key={columns[column] ?? 'action'} className="whitespace-nowrap">
                {cell}
              </Cell>
            ))}
          </tr>
        ))}
      </TableCard>
    </>
  )
}

/* ---------- Restaurants ---------- */

const fetchRestaurants = () => api('/payouts/restaurants', restaurantBalancesSchema)

export function RestaurantSettlementsPage() {
  const state = useLoad(fetchRestaurants)
  const [open, setOpen] = useState<Open>()
  const [tab, setTab] = useState<'all' | 'due' | 'settled'>('all')
  const partyOf = (row: RestaurantBalance): Party => ({ party: 'restaurant', id: row.id, name: row.name })
  return (
    <LoadState {...state}>
      {({ rows, totals }) => {
        const due = rows.filter((row) => row.duePaise > 0)
        const settled = rows.filter((row) => row.duePaise === 0)
        return (
          <div className="space-y-6">
            <StatCards
              stats={[
                { label: 'Earned by restaurants', value: rupees(totals.earnedPaise), icon: Store },
                { label: 'Paid out', value: rupees(totals.paidPaise), icon: Banknote, tone: 'green' },
                { label: 'Still due', value: rupees(totals.duePaise), note: `To ${due.length} restaurants`, icon: Wallet, tone: 'amber' },
              ]}
            />
            <Balances
              title="Restaurant Settlements"
              note="Pay a restaurant outside the panel, then record it here. Requests from restaurants are on the Withdrawal Requests page."
              columns={['Restaurant', 'Delivered Orders', 'Earned', 'Paid', 'Due']}
              rows={tab === 'all' ? rows : tab === 'due' ? due : settled}
              tabs={
                <PillTabs
                  value={tab}
                  onChange={setTab}
                  tabs={[
                    { value: 'all', label: 'All', count: rows.length },
                    { value: 'due', label: 'Payment due', count: due.length },
                    { value: 'settled', label: 'Settled', count: settled.length },
                  ]}
                />
              }
              onRefresh={() => void state.reload()}
              empty="A restaurant is listed here after its first delivered order."
              line={(row) => [row.name, row.phone, row.orders, row.earnedPaise / 100, row.paidPaise / 100, row.duePaise / 100]}
              cells={(row) => [
                <Two top={row.name} bottom={row.phone} />,
                row.orders.toLocaleString('en-IN'),
                rupees(row.earnedPaise),
                rupees(row.paidPaise),
                <Two top={rupees(row.duePaise)} bottom={row.overpaidPaise ? `Paid ${rupees(row.overpaidPaise)} too much` : undefined} />,
                <RowActions
                  label="Record payout"
                  onRecord={() => setOpen({ ...partyOf(row), show: { direction: 'pay_out', limitPaise: row.duePaise } })}
                  onHistory={() => setOpen({ ...partyOf(row), show: 'history' })}
                />,
              ]}
            />
            <Note>Earned is the restaurant's share of its delivered orders: food, GST and its own packaging, less commission.</Note>
            {open && <OpenWindow open={open} onSaved={() => void state.reload()} onClose={() => setOpen(undefined)} />}
          </div>
        )
      }}
    </LoadState>
  )
}
