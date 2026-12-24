import { useState } from 'react'
import { Ban, Plus } from 'lucide-react'
import { itemSchema } from '@shared/contracts/food'
import { store99Schema, type AdminItemDto, type Store99 } from '@shared/contracts/food/menu-admin'
import {
  ActionError, box, button, Cell, Field, ImageField, Panel, Pill, PillTabs, plainButton, SearchBox, smallButton, StatCards, Switch, TableCard, Toolbar, Thumb,
  useAction, usePager,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { fetchItems, has, lowestPrice, priceOf, restaurantsOf } from './menuData'
import { Approval, ListLimit, RestaurantFilter } from './menuParts'
import { api, inForm, Note, rupees, toPaise } from './parts'

const fetchPage = async () => {
  const [items, store] = await Promise.all([fetchItems(), api('/store99', store99Schema)])
  // By name, so a dish stays in its place when a mark changes.
  return { items: items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), store }
}

export function Store99Page() {
  const state = useLoad(fetchPage)
  return (
    <LoadState {...state}>
      {({ items, store }) => (
        <div className="space-y-6">
          <StatCards stats={[{ label: 'Dishes on the shelf', value: items.filter((item) => item.inStore99).length }]} />
          {/* A new key after a save, so the form starts again from what was saved. */}
          <ShelfForm key={JSON.stringify(store)} store={store} onSaved={state.reload} />
          <ShelfDishes items={items} store={store} reload={state.reload} />
        </div>
      )}
    </LoadState>
  )
}

const toForm = (store: Store99) => ({ ...store, maxPrice: store.maxPricePaise === null ? '' : inForm(store.maxPricePaise) })

function ShelfForm({ store, onSaved }: { store: Store99; onSaved: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(() => toForm(store))
  const set = (part: Partial<typeof form>) => setForm((now) => ({ ...now, ...part }))
  const isChanged = JSON.stringify(form) !== JSON.stringify(toForm(store))
  const save = () => {
    const { name, description, banner, isActive, maxPrice } = form
    return run(async () => {
      await api('/store99', store99Schema, { method: 'PUT', body: { name, description, banner, isActive, maxPricePaise: toPaise(maxPrice) } })
      await onSaved()
    })
  }
  return (
    <Panel title="The shelf" note="You set the shelf and its highest price, and choose the dishes below. A dish is sold at its own price.">
      <form
        className="grid items-start gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field label="Shelf name">
          <input required minLength={2} maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
        </Field>
        <Field label="Price ceiling (₹)" note="A dish can join the shelf up to this price. With sizes, its cheapest one counts.">
          <input required type="number" min={1} max={10_000} step={1} value={form.maxPrice} onChange={(e) => set({ maxPrice: e.target.value })} className={box} />
        </Field>
        <div className="md:col-span-2">
          <Field label="Description">
            <textarea rows={2} maxLength={300} value={form.description} onChange={(e) => set({ description: e.target.value })} className={box} />
          </Field>
        </div>
        <ImageField wide label="Banner" folder="food/store99" value={form.banner} onChange={(banner) => set({ banner })} />
        <div className="flex items-center gap-3 text-sm text-slate-700">
          <Switch on={form.isActive} label="The shelf is active" onChange={(isActive) => set({ isActive })} />
          {form.isActive ? 'Active' : 'Inactive'}
        </div>
        <div className="space-y-3 md:col-span-2">
          <Note>
            The Active switch and the price ceiling work at once. The customer app does not show the name, description and banner yet: its row is called &quot;99 Store&quot;.
          </Note>
          <ActionError error={error} />
          <div className="flex items-center justify-end gap-3">
            {isChanged && (
              <>
                <span className="text-xs text-amber-700">Unsaved changes</span>
                <button type="button" className={plainButton} onClick={() => setForm(toForm(store))}>
                  Discard
                </button>
              </>
            )}
            <button type="submit" disabled={!isChanged || busy} className={button}>
              Save
            </button>
          </div>
        </div>
      </form>
    </Panel>
  )
}

function ShelfDishes({ items, store, reload }: { items: AdminItemDto[]; store: Store99; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<'shelf' | 'other'>('shelf')
  const [query, setQuery] = useState('')
  const [restaurantId, setRestaurantId] = useState('')
  const isOver = (item: AdminItemDto) => store.maxPricePaise !== null && lowestPrice(item) > store.maxPricePaise
  const inTab = items.filter((item) => (tab === 'shelf' ? item.inStore99 : !item.inStore99 && item.approvalStatus === 'approved'))
  const found = inTab.filter((item) => (!restaurantId || item.restaurantId === restaurantId) && has(query, item.name, item.restaurantName))
  const { shown, pager } = usePager(found)

  const setFlags = (item: AdminItemDto, flags: { inStore99?: boolean; isRecommended?: boolean }) =>
    run(async () => {
      await api(`/items/${item.id}/flags`, itemSchema, { method: 'PUT', body: flags })
      await reload()
    })
  const move = (item: AdminItemDto) => {
    if (window.confirm(item.inStore99 ? `Remove "${item.name}" from the shelf?` : `Put "${item.name}" on the shelf?`)) void setFlags(item, { inStore99: !item.inStore99 })
  }

  return (
    <>
      <Toolbar note="Recommended dishes come first among the popular dishes of the customer app.">
        <PillTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'shelf', label: 'On the shelf' },
            { value: 'other', label: 'Other dishes' },
          ]}
        />
        <SearchBox label="Search dishes" value={query} onChange={setQuery} />
        <RestaurantFilter value={restaurantId} options={restaurantsOf(inTab)} onChange={setRestaurantId} />
      </Toolbar>
      <ListLimit count={items.length} />
      <ActionError error={error} />
      <TableCard
        columns={['Photo', 'Dish', 'Restaurant', 'Normal price', 'Shelf price', 'Status', 'Recommended', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty={tab === 'shelf' && !inTab.length ? 'No dishes on the shelf yet.' : 'No dish matches.'}
        footer={pager}
      >
        {shown.map((item) => (
          <tr key={item.id} className="hover:bg-slate-50/80">
            <Cell>
              <Thumb src={item.image} name={item.name} />
            </Cell>
            <Cell className="font-medium text-slate-900">{item.name}</Cell>
            <Cell>{item.restaurantName}</Cell>
            <Cell>{!item.variants.length && item.mrpPaise > item.pricePaise ? rupees(item.mrpPaise) : '—'}</Cell>
            <Cell className="font-semibold text-slate-900">{priceOf(item)}</Cell>
            <Cell>
              <div className="flex flex-wrap gap-1">
                {isOver(item) && <Pill tone="amber">Over ceiling</Pill>}
                <Approval value={item.approvalStatus} />
                {!item.isAvailable && <Pill>Unavailable</Pill>}
              </div>
            </Cell>
            <Cell>
              <Switch on={item.isRecommended} label={`${item.name} is recommended`} disabled={busy} onChange={(isRecommended) => void setFlags(item, { isRecommended })} />
            </Cell>
            <Cell className="text-right">
              <button
                type="button"
                disabled={busy || (!item.inStore99 && isOver(item))}
                onClick={() => move(item)}
                className={`${smallButton} inline-flex items-center gap-1.5 whitespace-nowrap`}
              >
                {item.inStore99 ? <Ban className="size-3.5" /> : <Plus className="size-3.5" />}
                {item.inStore99 ? 'Remove from shelf' : 'Put on shelf'}
              </button>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </>
  )
}
