import { useState } from 'react'
import { Check, Eye, Pencil, ShieldCheck, ShieldX, Store, Trash2, X } from 'lucide-react'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import type { ZoneDto } from '@shared/contracts/food/zones'
import { printTable } from '../../../admin/exports'
import {
  ActionError, AddButton, Cell, control, ExportButton, IconButton, PillTabs, SearchBox, StatCards, Switch, TableCard, Toolbar, usePager,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { RestaurantForm } from './RestaurantForm'
import {
  isOnline, matches, OwnerInfo, RestaurantInfo, RestaurantStatus, shortId, Stars, useRestaurants, zoneOf,
} from './restaurantParts'
import { RestaurantWindows } from './RestaurantWindows'

export { CommissionPage } from './Commission'
export { RestaurantRequestsPage } from './RestaurantRequests'

type Tab = 'all' | 'pending' | 'approved' | 'rejected' | 'active' | 'inactive'
const isIn: Record<Tab, (r: OwnedRestaurantDto) => boolean> = {
  all: () => true,
  pending: (r) => r.status === 'pending',
  approved: (r) => r.status === 'approved',
  rejected: (r) => r.status === 'rejected',
  active: isOnline,
  inactive: (r) => r.status === 'approved' && !r.isActive,
}
const tabNames: [Tab, string][] = [
  ['all', 'All'], ['pending', 'Pending (In review)'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['active', 'Active'], ['inactive', 'Inactive'],
]

/** The server sends the newest first. */
const orders = {
  newest: { label: 'Newest first', compare: () => 0 },
  name: { label: 'Name, A to Z', compare: (a, b) => a.name.localeCompare(b.name) },
  owner: { label: 'Owner, A to Z', compare: (a, b) => a.ownerName.localeCompare(b.ownerName) },
  rating: { label: 'Best rated', compare: (a, b) => b.rating - a.rating },
} satisfies Record<string, { label: string; compare: (a: OwnedRestaurantDto, b: OwnedRestaurantDto) => number }>
type Order = keyof typeof orders

export function RestaurantsPage() {
  const page = useRestaurants()
  /** The restaurant in the form. "new" is an empty form. */
  const [form, setForm] = useState<OwnedRestaurantDto | 'new'>()
  return (
    <LoadState {...page.state}>
      {({ restaurants, zones }) =>
        form ? (
          <RestaurantForm
            restaurant={form === 'new' ? undefined : form}
            zones={zones}
            onClose={() => setForm(undefined)}
            onSaved={async (saved) => {
              await page.state.reload()
              setForm(undefined)
              // The next thing to do for a new one is its documents, which are in the details.
              if (form === 'new') page.ask('view', saved.id)
            }}
          />
        ) : (
          <>
            <List page={page} restaurants={restaurants} zones={zones} onEdit={setForm} />
            <RestaurantWindows
              page={page}
              restaurants={restaurants}
              zones={zones}
              onEdit={(restaurant) => {
                page.close()
                setForm(restaurant)
              }}
            />
          </>
        )
      }
    </LoadState>
  )
}

function List({ page, restaurants, zones, onEdit }: {
  page: ReturnType<typeof useRestaurants>
  restaurants: OwnedRestaurantDto[]
  zones: ZoneDto[]
  onEdit: (restaurant: OwnedRestaurantDto | 'new') => void
}) {
  const { action, asked, ask, patch } = page
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [order, setOrder] = useState<Order>('newest')

  const shown = restaurants
    .map((restaurant) => ({ restaurant, zone: zoneOf(zones, restaurant) }))
    .filter(({ restaurant, zone }) => isIn[tab](restaurant) && matches(restaurant, query) && (!zoneId || (zone?.id ?? 'none') === zoneId))
    .sort((a, b) => orders[order].compare(a.restaurant, b.restaurant))
  const { shown: visible, start, pager } = usePager(shown)

  const exportList = () =>
    printTable(
      'Restaurants List',
      ['SL', 'Restaurant', 'ID', 'Owner', 'Phone', 'Zone', 'Rating', 'Status', 'Active'],
      shown.map(({ restaurant: r, zone }, index) => [
        String(index + 1), r.name, shortId(r.id), r.ownerName, r.phone, zone?.name ?? '—', r.ratingCount ? r.rating.toFixed(1) : '—', r.status, isOnline(r) ? 'Yes' : 'No',
      ])
    )

  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Total restaurants', value: restaurants.length, icon: Store, tone: 'blue' },
          { label: 'Active restaurants', value: restaurants.filter(isIn.active).length, icon: ShieldCheck, tone: 'green' },
          { label: 'Inactive restaurants', value: restaurants.filter(isIn.inactive).length, icon: ShieldX, tone: 'red' },
          { label: 'Waiting for approval', value: restaurants.filter(isIn.pending).length, icon: Eye, tone: 'amber' },
        ]}
      />
      <Toolbar>
        <PillTabs value={tab} onChange={setTab} tabs={tabNames.map(([value, label]) => ({ value, label, count: restaurants.filter(isIn[value]).length }))} />
        <SearchBox label="Search name, owner or phone" value={query} onChange={setQuery} />
        <select aria-label="Zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} className={control}>
          <option value="">All zones</option>
          {zones.filter((zone) => zone.isActive).map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
          <option value="none">Outside every zone</option>
        </select>
        <select aria-label="Order of the list" value={order} onChange={(e) => setOrder(e.target.value as Order)} className={control}>
          {Object.entries(orders).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ExportButton disabled={!shown.length} onClick={exportList} />
        <AddButton label="Add Restaurant" onClick={() => onEdit('new')} />
      </Toolbar>
      {!asked && <ActionError error={action.error} />}

      <TableCard
        columns={['SL', 'Restaurant Info', 'Owner Info', 'Zone', 'Rating', 'Status', { label: 'Action', className: 'text-center' }]}
        isEmpty={!shown.length}
        empty="No Data Found"
        emptyNote="No restaurants match your search"
        footer={pager}
      >
        {visible.map(({ restaurant: r, zone }, index) => (
          <tr key={r.id} className="hover:bg-slate-50/80">
            <Cell className="font-medium">{start + index + 1}</Cell>
            <Cell>
              <RestaurantInfo restaurant={r} onOpen={() => ask('view', r.id)} />
            </Cell>
            <Cell>
              <OwnerInfo restaurant={r} />
            </Cell>
            <Cell>{zone?.name ?? <span className="text-slate-400">Outside every zone</span>}</Cell>
            <Cell>
              <Stars rating={r.rating} count={r.ratingCount} />
            </Cell>
            <Cell className="space-y-2">
              <RestaurantStatus status={r.status} />
              {r.status === 'approved' && (
                <div className="flex items-center gap-2" title={r.closedReason}>
                  <Switch label={`${r.name} is active`} on={r.isActive} disabled={action.busy} onChange={(isActive) => void patch(r.id, { isActive })} />
                  <span className={`text-xs font-medium ${r.isOpen ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {r.isOpen ? 'Taking orders' : r.isActive ? 'Closed now' : 'Offline'}
                  </span>
                </div>
              )}
              {r.rejectionReason && <p className="max-w-52 text-xs text-rose-600">{r.rejectionReason}</p>}
            </Cell>
            <Cell>
              <div className="flex items-center justify-center gap-1">
                <IconButton icon={Eye} label="View details" onClick={() => ask('view', r.id)} />
                <IconButton icon={Pencil} label="Edit restaurant" onClick={() => onEdit(r)} />
                {r.status === 'pending' && <IconButton icon={Check} label="Approve" onClick={() => ask('approve', r.id)} />}
                {r.status === 'pending' && <IconButton icon={X} tone="red" label="Reject" onClick={() => ask('reject', r.id)} />}
                {r.status === 'approved' && <IconButton icon={ShieldX} tone="red" label="Ban restaurant (removes its approval)" onClick={() => ask('ban', r.id)} />}
                {r.status === 'rejected' && <IconButton icon={ShieldCheck} label="Approve this restaurant again" onClick={() => ask('restore', r.id)} />}
                <IconButton icon={Trash2} tone="red" label="Delete restaurant" onClick={() => ask('delete', r.id)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}
