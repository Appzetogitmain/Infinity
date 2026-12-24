import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { brandSchema, itemSchema, type BrandDto } from '@shared/contracts/food'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, DataTable, Field, Photo, PhotoInput, smallButton, useAction } from './parts'

const brandsSchema = z.array(brandSchema)
const itemsSchema = z.array(itemSchema)
const fetchPage = async () => {
  const [brands, items] = await Promise.all([api('/brands', brandsSchema), api('/items', itemsSchema)])
  // By name, so a dish stays in its place when its brand changes.
  return { brands, items: items.sort((a, b) => a.name.localeCompare(b.name)) }
}

type Brand = Omit<BrandDto, 'id' | 'itemCount'>
const empty: Brand = { name: '', logo: '', isActive: true, sortOrder: 0 }

export function BrandsPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<Brand>(empty)
  /** The brand being changed. Without one, the form adds a new brand. */
  const [editing, setEditing] = useState<string>()
  const set = (change: Partial<Brand>) => setForm((now) => ({ ...now, ...change }))
  const close = () => {
    setEditing(undefined)
    setForm(empty)
  }

  const save = (body: Brand, id?: string) =>
    run(async () => {
      await api(`/brands${id ? `/${id}` : ''}`, brandSchema, { method: id ? 'PUT' : 'POST', body })
      await state.reload()
    })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await save(form, editing)) close()
  }
  const remove = ({ id, name }: BrandDto) => {
    if (!window.confirm(`Delete the brand "${name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/brands/${id}`, z.null(), { method: 'DELETE' })
      if (editing === id) close()
      await state.reload()
    })
  }
  const setBrand = (itemId: string, brandId: string | null) =>
    run(async () => {
      await api(`/items/${itemId}/brand`, itemSchema, { method: 'PUT', body: { brandId } })
      await state.reload()
    })

  return (
    <LoadState {...state}>
      {({ brands, items }) => (
        <>
          <Section title={editing ? 'Change the brand' : 'Add a brand'} note='A chain or maker of dishes, for "Shop by brand" in the customer app'>
            <form onSubmit={(e) => void submit(e)} className="grid items-start gap-4 md:grid-cols-[1fr_1fr_8rem_auto]">
              <Field label="Name">
                <input required minLength={2} maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} className={control} />
              </Field>
              <div className="flex items-start gap-3">
                <div className="grow">
                  <PhotoInput label="Logo (optional)" folder="food/brands" value={form.logo} onChange={(logo) => set({ logo })} />
                </div>
                {form.logo && <div className="pt-6"><Photo src={form.logo} /></div>}
              </div>
              <Field label="Order">
                <input type="number" min={0} max={10000} required value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={control} />
              </Field>
              <div className="flex items-center gap-2 pt-6">
                <button type="submit" disabled={busy} className={button}>
                  {editing ? 'Save' : 'Add'}
                </button>
                {editing && (
                  <button type="button" className={smallButton} onClick={close}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
            <ActionError error={error} />
          </Section>
          <DataTable
            columns={['Logo', 'Brand', 'Dishes', 'Order', 'Active', 'Actions']}
            rows={brands.map(({ id, itemCount, ...brand }) => ({
              key: id,
              search: brand.name,
              cells: [
                <Photo src={brand.logo} />,
                brand.name,
                itemCount,
                brand.sortOrder,
                <Switch
                  label={`${brand.name} is active`}
                  checked={brand.isActive}
                  disabled={busy}
                  onChange={(isActive) => void save({ ...brand, isActive }, id)}
                />,
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={smallButton}
                    onClick={() => {
                      setEditing(id)
                      setForm(brand)
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy || itemCount > 0}
                    title={itemCount > 0 ? 'Dishes use this brand. Take it off them first, or switch it off.' : undefined}
                    className={smallButton}
                    onClick={() => remove({ id, itemCount, ...brand })}
                  >
                    Delete
                  </button>
                </div>,
              ],
            }))}
          />
          <Section title="Dishes and their brand" note="Customers see a brand once it is active and one of its dishes is approved">
            <DataTable
              columns={['Image', 'Dish', 'Restaurant', 'Brand']}
              rows={items.map((item) => ({
                key: item.id,
                search: `${item.name} ${item.restaurantName} ${item.brandName}`,
                cells: [
                  <Photo src={item.image} />,
                  item.name,
                  item.restaurantName,
                  <select
                    aria-label={`Brand of ${item.name}`}
                    value={item.brandId ?? ''}
                    disabled={busy}
                    onChange={(e) => void setBrand(item.id, e.target.value || null)}
                    className={`${control} h-8 text-xs`}
                  >
                    <option value="">No brand</option>
                    {brands.map((brand) => (
                      <option key={brand.id} value={brand.id}>
                        {brand.name}
                      </option>
                    ))}
                  </select>,
                ],
              }))}
            />
          </Section>
        </>
      )}
    </LoadState>
  )
}
