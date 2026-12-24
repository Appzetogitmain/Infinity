import { useState } from 'react'
import { Info } from 'lucide-react'
import { adminItemSchema, type AdminItemDto } from '@shared/contracts/food/menu-admin'
import { ActionError, Cell, PillTabs, SearchBox, Switch, TableCard, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { fetchItems, has, priceOf, restaurantsOf } from './menuData'
import { FoodMark, ListLimit, RestaurantFilter } from './menuParts'
import { api } from './parts'

/** By name, so a row stays in its place when it is switched. */
const fetchByName = async () => (await fetchItems()).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))

export function StockPage() {
  const state = useLoad(fetchByName)
  return <LoadState {...state}>{(items) => <Availability items={items} reload={state.reload} />}</LoadState>
}

function Availability({ items, reload }: { items: AdminItemDto[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<'all' | 'on' | 'off'>('all')
  const [query, setQuery] = useState('')
  const [restaurantId, setRestaurantId] = useState('')
  const found = items.filter(
    (item) =>
      (tab === 'all' || item.isAvailable === (tab === 'on')) &&
      (!restaurantId || item.restaurantId === restaurantId) &&
      has(query, item.name, item.restaurantName, item.categoryName)
  )
  const { shown, pager } = usePager(found, 50)
  const change = (id: string, isAvailable: boolean) =>
    run(async () => {
      await api(`/items/${id}/availability`, adminItemSchema, { method: 'PUT', body: { isAvailable } })
      await reload()
    })
  return (
    <div className="space-y-6">
      <Toolbar note="Switch a dish off to stop customers ordering it, and on again when it is back. Changes apply at once.">
        <PillTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'all', label: 'All dishes' },
            { value: 'on', label: 'Available' },
            { value: 'off', label: 'Switched off', count: items.filter((item) => !item.isAvailable).length },
          ]}
        />
        <SearchBox label="Search a dish" value={query} onChange={setQuery} />
        <RestaurantFilter value={restaurantId} options={restaurantsOf(items)} onChange={setRestaurantId} />
      </Toolbar>
      <ListLimit count={items.length} />
      <ActionError error={error} />
      <TableCard
        columns={['Dish', 'Restaurant', 'Category', { label: 'Price', className: 'text-right' }, { label: 'Available', className: 'text-center' }]}
        isEmpty={!found.length}
        empty={tab === 'off' && !query && !restaurantId ? 'No dish is switched off.' : 'No dish matches.'}
        footer={pager}
      >
        {shown.map((item) => (
          <tr key={item.id} className="hover:bg-slate-50/80">
            <Cell>
              <p className="flex items-center gap-2 font-medium text-slate-900">
                <FoodMark type={item.foodType} /> {item.name}
              </p>
              {item.approvalStatus !== 'approved' && (
                <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                  <Info className="size-3" /> Not live on the menu yet ({item.approvalStatus})
                </p>
              )}
            </Cell>
            <Cell>{item.restaurantName}</Cell>
            <Cell>{item.categoryName}</Cell>
            <Cell className="text-right">{priceOf(item)}</Cell>
            <Cell>
              <div className="flex items-center justify-center gap-2">
                <Switch on={item.isAvailable} label={`${item.name} is available`} disabled={busy} onChange={(on) => void change(item.id, on)} />
                <span className={`w-16 text-xs ${item.isAvailable ? 'text-emerald-700' : 'text-slate-500'}`}>{item.isAvailable ? 'Available' : 'Off'}</span>
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}
