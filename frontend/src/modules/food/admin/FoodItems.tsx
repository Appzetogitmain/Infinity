import { useState } from 'react'
import { Eye, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import type { AdminItemDto } from '@shared/contracts/food/menu-admin'
import { ActionError, AddButton, Cell, IconButton, Pill, SearchBox, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { packagingOf } from './dishForm'
import { DishWindow } from './DishWindow'
import { fetchDishPage, has, priceOf, restaurantsOf } from './menuData'
import { Approval, Detail, FoodMark, ListLimit, RestaurantFilter } from './menuParts'
import { api, rupees, Two, words } from './parts'

type Page = Awaited<ReturnType<typeof fetchDishPage>>

/** Every dish of every restaurant. */
export function ItemsPage() {
  const state = useLoad(fetchDishPage)
  return <LoadState {...state}>{(page) => <FoodList page={page} reload={state.reload} />}</LoadState>
}

function FoodList({ page: { items, restaurants, brands }, reload }: { page: Page; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [restaurantId, setRestaurantId] = useState('')
  const [viewed, setViewed] = useState<AdminItemDto>()
  /** The dish in the form. "new" is an empty form. */
  const [open, setOpen] = useState<AdminItemDto | 'new'>()

  const found = items.filter(
    (item) => (!restaurantId || item.restaurantId === restaurantId) && has(query, item.name, item.restaurantName, item.categoryName, item.brandName)
  )
  const { shown, start, pager } = usePager(found)
  const remove = (item: AdminItemDto) => {
    if (!window.confirm(`Are you sure you want to delete "${item.name}"? This action cannot be undone.`)) return
    void run(async () => {
      await api(`/items/${item.id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }

  return (
    <div className="space-y-6">
      <Toolbar
        note={
          <span className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            Food List <Pill>{found.length.toLocaleString('en-IN')}</Pill>
          </span>
        }
      >
        <SearchBox label="Search foods" value={query} onChange={setQuery} />
        <RestaurantFilter value={restaurantId} options={restaurantsOf(items)} onChange={setRestaurantId} />
        <AddButton label="Add Food" onClick={() => setOpen('new')} />
      </Toolbar>
      <ListLimit count={items.length} />
      <ActionError error={error} />
      <TableCard
        columns={['SL', 'Image', 'Title', 'Restaurant', 'Category', { label: 'Action', className: 'text-center' }]}
        isEmpty={!found.length}
        empty="No Data Found"
        emptyNote="No food items match your search or restaurant filter"
        footer={pager}
      >
        {shown.map((item, index) => (
          <tr key={item.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <Thumb src={item.image} name={item.name} />
            </Cell>
            <Cell>
              <Two top={item.name} bottom={item.brandName} />
              {item.approvalStatus !== 'approved' && <Approval value={item.approvalStatus} />}
              {item.pendingEdit && <Pill tone="amber">Change waiting</Pill>}
            </Cell>
            <Cell>{item.restaurantName}</Cell>
            <Cell>{item.categoryName}</Cell>
            <Cell>
              <div className="flex justify-center gap-1">
                <IconButton icon={Eye} label={`View ${item.name}`} onClick={() => setViewed(item)} />
                <IconButton icon={Pencil} label={`Edit ${item.name}`} onClick={() => setOpen(item)} />
                <IconButton icon={Trash2} tone="red" label={`Delete ${item.name}`} disabled={busy} onClick={() => remove(item)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {viewed && <DetailsWindow item={viewed} onClose={() => setViewed(undefined)} />}
      {open && (
        <DishWindow
          item={open === 'new' ? undefined : open}
          restaurantId={restaurantId}
          restaurants={restaurants}
          brands={brands}
          onClose={() => setOpen(undefined)}
          onSaved={reload}
        />
      )}
    </div>
  )
}

const DetailsWindow = ({ item, onClose }: { item: AdminItemDto; onClose: () => void }) => (
  <Window title="Food Details" onClose={onClose}>
    <div className="flex items-center gap-4">
      <Thumb src={item.image} name={item.name} className="size-20" />
      <p className="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <FoodMark type={item.foodType} /> {item.name}
      </p>
    </div>
    <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <Detail label="Restaurant">{item.restaurantName}</Detail>
      <Detail label="Category">{item.categoryName}</Detail>
      <Detail label="Price">{rupees(item.pricePaise)}</Detail>
      <Detail label="Food type">{[item.foodType, ...item.dietaryTags].map(words).join(', ')}</Detail>
      <Detail label="Approval">
        <Approval value={item.approvalStatus} />
        {item.rejectionReason && <p className="mt-1 text-xs text-rose-600">{item.rejectionReason}</p>}
      </Detail>
      <Detail label="Available">{item.isAvailable ? 'Yes' : 'No'}</Detail>
      <Detail label="Packaging">{packagingOf(item, rupees) || 'No charge'}</Detail>
      <Detail label="Served">{[...item.availableDays, ...item.mealTimes].map(words).join(', ') || 'Always'}</Detail>
    </div>
    {item.variants.length > 0 && (
      <div className="space-y-2 rounded-xl border border-slate-200 p-4">
        <p className="font-semibold text-slate-800">Variants</p>
        {item.variants.map((size) => (
          <p key={size.id} className="flex justify-between text-slate-700">
            {size.name} <b className="text-slate-900">{rupees(size.pricePaise)}</b>
          </p>
        ))}
      </div>
    )}
    {item.description && <p className="text-slate-700">{item.description}</p>}
  </Window>
)

/* ---------- Food Variants ---------- */

/** Every size of every dish. Sizes are changed in the form of their dish. */
export function VariantsPage() {
  const state = useLoad(fetchDishPage)
  return <LoadState {...state}>{(page) => <VariantList page={page} reload={state.reload} />}</LoadState>
}

function VariantList({ page: { items, restaurants, brands }, reload }: { page: Page; reload: () => Promise<unknown> }) {
  const [query, setQuery] = useState('')
  const [restaurantId, setRestaurantId] = useState('')
  const [open, setOpen] = useState<AdminItemDto>()
  const withSizes = items.filter((item) => item.variants.length > 0)
  const found = withSizes
    .filter((item) => !restaurantId || item.restaurantId === restaurantId)
    .flatMap((item) => item.variants.map((size) => ({ item, size })))
    .filter(({ item, size }) => has(query, item.name, item.restaurantName, size.name))
  const { shown, start, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <Toolbar note="The sizes a dish is sold in, each at its own price. To add sizes to a dish, edit it in Food Items.">
        <SearchBox label="Search dishes and variants" value={query} onChange={setQuery} />
        <RestaurantFilter value={restaurantId} options={restaurantsOf(withSizes)} onChange={setRestaurantId} />
      </Toolbar>
      <ListLimit count={items.length} />
      <TableCard
        columns={['SL', 'Dish', 'Variant', 'Restaurant', 'Price', 'Per order', 'Status', { label: 'Action', className: 'text-center' }]}
        isEmpty={!found.length}
        empty="No variants found"
        footer={pager}
      >
        {shown.map(({ item, size }, index) => (
          <tr key={size.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={item.image} name={item.name} />
                <Two top={item.name} bottom={priceOf(item)} />
              </div>
            </Cell>
            <Cell className="font-medium">{size.name}</Cell>
            <Cell>{item.restaurantName}</Cell>
            <Cell className="font-semibold">{rupees(size.pricePaise)}</Cell>
            <Cell>
              {size.minQuantity ?? item.minQuantity} to {(size.maxQuantity ?? item.maxQuantity) || 'any'}
            </Cell>
            <Cell>
              <Approval value={item.approvalStatus} />
            </Cell>
            <Cell className="text-center">
              <IconButton icon={Pencil} label={`Edit ${item.name}`} onClick={() => setOpen(item)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && <DishWindow item={open} restaurants={restaurants} brands={brands} onClose={() => setOpen(undefined)} onSaved={reload} />}
    </div>
  )
}
