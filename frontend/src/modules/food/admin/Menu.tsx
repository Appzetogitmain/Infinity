import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { addonSchema, foodCategorySchema, itemSchema, type FoodCategoryDto, type ItemDto } from '@shared/contracts/food'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, button, control, DataTable, Decide, Field, Photo, rupees, Two, useAction, words } from './parts'

const itemsSchema = z.array(itemSchema)
const categoriesSchema = z.array(foodCategorySchema)
const addonsSchema = z.array(addonSchema)
const fetchItems = () => api('/items', itemsSchema)
/** Only dishes customers can buy, by name, so a row stays in its place when a mark changes. */
const fetchApproved = async () =>
  (await fetchItems()).filter((item) => item.approvalStatus === 'approved').sort((a, b) => a.name.localeCompare(b.name))
const fetchWaiting = () => api('/items?waiting=true', itemsSchema)
const fetchCategories = () => api('/categories', categoriesSchema)
const fetchAddons = () => api('/addons', addonsSchema)

const searchText = (item: ItemDto) => `${item.name} ${item.restaurantName}`
const priceOf = (item: Pick<ItemDto, 'variants' | 'pricePaise'>) =>
  item.variants.length
    ? item.variants.map((v) => `${v.name} ${rupees(v.pricePaise)}`).join(', ')
    : rupees(item.pricePaise)

/* ---------- Categories shared by all restaurants ---------- */

export function CategoriesPage() {
  const state = useLoad(fetchCategories)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState({ name: '', image: '', sortOrder: '0' })

  const save = (category: Omit<FoodCategoryDto, 'id' | 'restaurantId'>, id?: string) =>
    run(async () => {
      await api(`/categories${id ? `/${id}` : ''}`, foodCategorySchema, { method: id ? 'PUT' : 'POST', body: category })
      await state.reload()
    })
  async function add(event: FormEvent) {
    event.preventDefault()
    if (await save({ ...form, sortOrder: Number(form.sortOrder), isActive: true })) setForm({ name: '', image: '', sortOrder: '0' })
  }

  return (
    <>
      <Section title="Add a category" note="Every restaurant can use it for its items">
        <form onSubmit={add} className="grid items-end gap-4 md:grid-cols-[1fr_1fr_8rem_auto]">
          <Field label="Name">
            <input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={control} />
          </Field>
          <Field label="Image link (optional)">
            <input type="url" placeholder="https://" value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} className={control} />
          </Field>
          <Field label="Order">
            <input type="number" min={0} required value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className={control} />
          </Field>
          <button type="submit" disabled={busy} className={button}>
            Add
          </button>
        </form>
        <ActionError error={error} />
      </Section>
      <LoadState {...state}>
        {(categories) => (
          <DataTable
            columns={['Image', 'Category', 'Order', 'Active']}
            rows={categories.map((category) => ({
              key: category.id,
              search: category.name,
              cells: [
                <Photo src={category.image} />,
                category.name,
                category.sortOrder,
                <Switch
                  label={`${category.name} is active`}
                  checked={category.isActive}
                  disabled={busy}
                  onChange={(isActive) => void save({ ...category, isActive }, category.id)}
                />,
              ],
            }))}
          />
        )}
      </LoadState>
    </>
  )
}

/* ---------- Items ---------- */

export function ItemsPage() {
  const state = useLoad(fetchItems)
  const { run, busy, error } = useAction()
  const setFree = (id: string, isFreeDelivery: boolean) =>
    run(async () => {
      await api(`/items/${id}`, itemSchema, { method: 'PATCH', body: { isFreeDelivery } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(items) => (
        <>
          <ActionError error={error} />
          <DataTable
            columns={['Image', 'Title', 'Restaurant', 'Price', 'Type', 'Approval', 'Free delivery']}
            rows={items.map((item) => ({
              key: item.id,
              search: searchText(item),
              cells: [
                <Photo src={item.image} />,
                item.name,
                item.restaurantName,
                priceOf(item),
                [item.foodType, ...item.dietaryTags].map(words).join(', '),
                <Badge value={item.approvalStatus} />,
                <Switch
                  label={`${item.name} has free delivery`}
                  checked={item.isFreeDelivery}
                  disabled={busy}
                  onChange={(on) => void setFree(item.id, on)}
                />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

/* ---------- The marks only an admin sets: the 99 Store and "recommended" ---------- */

export function Store99Page() {
  const state = useLoad(fetchApproved)
  const { run, busy, error } = useAction()
  const setFlags = (id: string, flags: { inStore99?: boolean; isRecommended?: boolean }) =>
    run(async () => {
      await api(`/items/${id}/flags`, itemSchema, { method: 'PUT', body: flags })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(items) => (
        <>
          <p className="text-sm text-neutral-500">
            Approved dishes. &quot;99 Store&quot; lists a dish in the 99 Store of the customer app; its price stays the price of the dish.
            &quot;Recommended&quot; shows it first among the popular dishes.
          </p>
          <ActionError error={error} />
          <DataTable
            columns={['Photo', 'Dish', 'Restaurant', 'Price', 'Brand', '99 Store', 'Recommended']}
            rows={items.map((item) => ({
              key: item.id,
              search: `${searchText(item)} ${item.brandName}`,
              cells: [
                <Photo src={item.image} />,
                <Two top={item.name} bottom={item.isAvailable ? '' : 'Out of stock'} />,
                item.restaurantName,
                <Two
                  top={priceOf(item)}
                  bottom={item.mrpPaise > item.pricePaise && !item.variants.length ? <s>{rupees(item.mrpPaise)}</s> : undefined}
                />,
                item.brandName || '—',
                <Switch
                  label={`${item.name} is in the 99 Store`}
                  checked={item.inStore99}
                  disabled={busy}
                  onChange={(inStore99) => void setFlags(item.id, { inStore99 })}
                />,
                <Switch
                  label={`${item.name} is recommended`}
                  checked={item.isRecommended}
                  disabled={busy}
                  onChange={(isRecommended) => void setFlags(item.id, { isRecommended })}
                />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

export function VariantsPage() {
  return (
    <LoadState {...useLoad(fetchItems)}>
      {(items) => (
        <DataTable
          columns={['Dish', 'Variant', 'Restaurant', 'Price', 'Status']}
          rows={items.flatMap((item) =>
            item.variants.map((variant) => ({
              key: variant.id,
              search: `${searchText(item)} ${variant.name}`,
              cells: [item.name, variant.name, item.restaurantName, rupees(variant.pricePaise), <Badge value={item.approvalStatus} />],
            }))
          )}
        />
      )}
    </LoadState>
  )
}

export function StockPage() {
  return (
    <LoadState {...useLoad(fetchItems)}>
      {(items) => (
        <DataTable
          columns={['Dish', 'Restaurant', 'Price', 'Available']}
          rows={items.map((item) => ({
            key: item.id,
            search: searchText(item),
            cells: [item.name, item.restaurantName, priceOf(item), item.isAvailable ? 'In stock' : 'Out of stock'],
          }))}
        />
      )}
    </LoadState>
  )
}

/** What an owner changed, next to what customers see now. */
function Changes({ item }: { item: ItemDto }) {
  const edit = item.pendingEdit
  if (!edit) return <span className="text-neutral-500">New item</span>
  const pairs: [string, string, string][] = [
    ['Name', item.name, edit.name],
    ['Price', priceOf(item), edit.variants.length ? edit.variants.map((v) => `${v.name} ${rupees(v.pricePaise)}`).join(', ') : rupees(edit.pricePaise)],
    ['Description', item.description, edit.description],
    ['Type', [item.foodType, ...item.dietaryTags].join(', '), [edit.foodType, ...edit.dietaryTags].join(', ')],
    ['Packaging', rupees(item.packagingPaise), rupees(edit.packagingPaise)],
    ['Image', item.image, edit.image],
    ['Quantity', `${item.minQuantity}–${item.maxQuantity || 'any'}`, `${edit.minQuantity}–${edit.maxQuantity || 'any'}`],
    ['Served', [...item.availableDays, ...item.mealTimes].join(', '), [...edit.availableDays, ...edit.mealTimes].join(', ')],
    ['Add-ons', String(item.addonIds.length), String(edit.addonIds.length)],
  ]
  const changed = pairs.filter(([, before, after]) => before !== after)
  return (
    <ul className="max-w-md space-y-1 text-xs whitespace-normal">
      {changed.map(([label, before, after]) => (
        <li key={label} className="break-words">
          <b>{label}:</b> <s className="text-neutral-500">{before || 'none'}</s> → {after || 'none'}
        </li>
      ))}
      {!changed.length && <li>Only the category, GST setting or size limits changed.</li>}
    </ul>
  )
}

export function FoodApprovalsPage() {
  const state = useLoad(fetchWaiting)
  const { run, busy, error } = useAction()
  const decide = (id: string, body: Decision) =>
    run(async () => {
      await api(`/items/${id}/decision`, itemSchema, { method: 'POST', body })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(items) => (
        <>
          <p className="text-sm text-neutral-500">New items, and changes to items already on the menu. Add-ons are approved on their own page.</p>
          <ActionError error={error} />
          <DataTable
            columns={['Image', 'Item Name', 'Type', 'Price now', 'Change', 'Action']}
            rows={items.map((item) => ({
              key: item.id,
              search: searchText(item),
              cells: [
                <Photo src={item.pendingEdit?.image || item.image} />,
                <Two top={item.name} bottom={item.restaurantName} />,
                words(item.foodType),
                priceOf(item),
                <Changes item={item} />,
                <Decide busy={busy} onDecide={(answer) => void decide(item.id, answer)} />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

export function AddonsPage() {
  const state = useLoad(fetchAddons)
  const { run, busy, error } = useAction()
  const decide = (id: string, body: Decision) =>
    run(async () => {
      await api(`/addons/${id}/decision`, addonSchema, { method: 'POST', body })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(addons) => (
        <>
          <ActionError error={error} />
          <DataTable
            columns={['Name', 'Price', 'Change', 'Available', 'Status', 'Action']}
            rows={addons.map((addon) => ({
              key: addon.id,
              search: addon.name,
              cells: [
                addon.name,
                rupees(addon.pricePaise),
                addon.pendingEdit ? `${addon.pendingEdit.name}, ${rupees(addon.pendingEdit.pricePaise)}` : '—',
                addon.isAvailable ? 'Yes' : 'No',
                <Badge value={addon.approvalStatus} />,
                (addon.pendingEdit || addon.approvalStatus === 'pending') && (
                  <Decide busy={busy} onDecide={(answer) => void decide(addon.id, answer)} />
                ),
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}
