import { useState } from 'react'
import { Check, Eye, X } from 'lucide-react'
import { printTable } from '../../../admin/exports'
import { ActionError, Cell, control, ExportButton, IconButton, PillTabs, plainButton, SearchBox, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { dateTime } from './parts'
import { matches, OwnerInfo, RestaurantInfo, RestaurantStatus, shortId, useRestaurants, zoneOf } from './restaurantParts'
import { RestaurantWindows } from './RestaurantWindows'

type Tab = 'pending' | 'rejected'
const noFilters = { zoneId: '', from: '', to: '' }

/** Restaurants that wait for an answer, and those that were refused. */
export function RestaurantRequestsPage() {
  const page = useRestaurants()
  const [tab, setTab] = useState<Tab>('pending')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(noFilters)
  return (
    <LoadState {...page.state}>
      {({ restaurants, zones }) => {
        const count = (status: Tab) => restaurants.filter((r) => r.status === status).length
        const rows = restaurants
          .map((restaurant) => ({ restaurant, zone: zoneOf(zones, restaurant) }))
          .filter(({ restaurant: r, zone }) => {
            const at = new Date(r.createdAt)
            return (
              r.status === tab &&
              matches(r, query) &&
              (!filters.zoneId || (zone?.id ?? 'none') === filters.zoneId) &&
              (!filters.from || at >= new Date(`${filters.from}T00:00:00`)) &&
              (!filters.to || at <= new Date(`${filters.to}T23:59:59`))
            )
          })
        return (
          <div className="space-y-6">
            <Toolbar>
              <PillTabs
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: 'pending', label: 'Pending Requests', count: count('pending') },
                  { value: 'rejected', label: 'Rejected Requests', count: count('rejected') },
                ]}
              />
              <SearchBox label="Search name, owner or phone" value={query} onChange={setQuery} />
              <select aria-label="Zone" value={filters.zoneId} onChange={(e) => setFilters({ ...filters, zoneId: e.target.value })} className={control}>
                <option value="">All zones</option>
                {zones.filter((zone) => zone.isActive).map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}
                  </option>
                ))}
                <option value="none">Outside every zone</option>
              </select>
              <label className="flex items-center gap-2 text-sm text-slate-500">
                From
                <input type="date" max={filters.to} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className={control} />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-500">
                To
                <input type="date" min={filters.from} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className={control} />
              </label>
              {Object.values(filters).some(Boolean) && (
                <button type="button" className={plainButton} onClick={() => setFilters(noFilters)}>
                  Reset
                </button>
              )}
              <ExportButton
                disabled={!rows.length}
                onClick={() =>
                  printTable(
                    tab === 'pending' ? 'Pending Restaurant Requests' : 'Rejected Restaurant Requests',
                    ['SL', 'Restaurant', 'ID', 'Owner', 'Phone', 'Zone', 'Requested'],
                    rows.map(({ restaurant: r, zone }, index) => [String(index + 1), r.name, shortId(r.id), r.ownerName, r.phone, zone?.name ?? '—', dateTime(r.createdAt)])
                  )
                }
              />
            </Toolbar>
            {!page.asked && <ActionError error={page.action.error} />}
            <Requests key={tab} rows={rows} onAsk={page.ask} />
            <RestaurantWindows page={page} restaurants={restaurants} zones={zones} />
          </div>
        )
      }}
    </LoadState>
  )
}

function Requests({ rows, onAsk }: {
  rows: { restaurant: Parameters<typeof RestaurantInfo>[0]['restaurant']; zone: { name: string } | null }[]
  onAsk: ReturnType<typeof useRestaurants>['ask']
}) {
  const { shown, start, pager } = usePager(rows)
  return (
    <TableCard
      columns={['SL', 'Restaurant Info', 'Owner Info', 'Zone', 'Requested', 'Status', { label: 'Action', className: 'text-center' }]}
      isEmpty={!rows.length}
      empty="No Data Found"
      emptyNote="No restaurant requests match your search"
      footer={pager}
    >
      {shown.map(({ restaurant: r, zone }, index) => (
        <tr key={r.id} className="hover:bg-slate-50/80">
          <Cell className="font-medium">{start + index + 1}</Cell>
          <Cell>
            <RestaurantInfo restaurant={r} onOpen={() => onAsk('view', r.id)} />
          </Cell>
          <Cell>
            <OwnerInfo restaurant={r} />
          </Cell>
          <Cell>{zone?.name ?? <span className="text-slate-400">Outside every zone</span>}</Cell>
          <Cell className="whitespace-nowrap">{dateTime(r.createdAt)}</Cell>
          <Cell className="space-y-1">
            <RestaurantStatus status={r.status} />
            {r.rejectionReason && <p className="max-w-52 text-xs text-rose-600">{r.rejectionReason}</p>}
          </Cell>
          <Cell>
            <div className="flex items-center justify-center gap-1">
              <IconButton icon={Eye} label="View details" onClick={() => onAsk('view', r.id)} />
              <IconButton icon={Check} label="Approve" onClick={() => onAsk('approve', r.id)} />
              {r.status === 'pending' && <IconButton icon={X} tone="red" label="Reject" onClick={() => onAsk('reject', r.id)} />}
            </div>
          </Cell>
        </tr>
      ))}
    </TableCard>
  )
}
