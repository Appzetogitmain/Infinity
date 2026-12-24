import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { brandSchema, type BrandDto } from '@shared/contracts/food'
import {
  ActionError, AddButton, box, Cell, Field, IconButton, ImageField, PillTabs, SearchBox, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { has } from './menuData'
import { Tick } from './menuParts'
import { api } from './parts'

const brandsSchema = z.array(brandSchema)
const fetchBrands = () => api('/brands', brandsSchema)
type Brand = Omit<BrandDto, 'id' | 'itemCount'>

/** The makes a dish is sold under. A dish gets its brand in the dish form of Food Items. */
export function BrandsPage() {
  const state = useLoad(fetchBrands)
  return <LoadState {...state}>{(brands) => <BrandList brands={brands} reload={state.reload} />}</LoadState>
}

const save = (body: Brand, id?: string) => api(`/brands${id ? `/${id}` : ''}`, brandSchema, { method: id ? 'PUT' : 'POST', body })

function BrandList({ brands, reload }: { brands: BrandDto[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'active' | 'inactive'>('all')
  /** The brand in the window. "new" is an empty form. */
  const [open, setOpen] = useState<BrandDto | 'new'>()
  const found = brands.filter((brand) => (tab === 'all' || brand.isActive === (tab === 'active')) && has(query, brand.name))
  const { shown, pager } = usePager(found)

  const setActive = ({ id, name, logo, sortOrder }: BrandDto, isActive: boolean) =>
    run(async () => {
      await save({ name, logo, sortOrder, isActive }, id)
      await reload()
    })
  const remove = ({ id, name }: BrandDto) => {
    if (!window.confirm(`Remove the brand "${name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/brands/${id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }

  return (
    <div className="space-y-6">
      <Toolbar note='The makes a dish is sold under. They appear in the Brand list of the dish form and, once a dish on sale has one, in "Shop by brand" in the customer app.'>
        <PillTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
        />
        <SearchBox label="Search brands" value={query} onChange={setQuery} />
        <AddButton label="Add brand" onClick={() => setOpen('new')} />
      </Toolbar>
      <ActionError error={error} />
      <TableCard
        columns={['Brand', 'Dishes', 'Order', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!found.length}
        empty={brands.length ? 'No brand matches.' : 'No brands yet'}
        emptyNote={brands.length ? undefined : 'Add the first one, then pick it on a dish.'}
        footer={pager}
      >
        {shown.map((brand) => (
          <tr key={brand.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3 font-medium text-slate-900">
                <Thumb src={brand.logo} name={brand.name} /> {brand.name}
              </div>
            </Cell>
            <Cell>{brand.itemCount}</Cell>
            <Cell>{brand.sortOrder}</Cell>
            <Cell>
              <Switch on={brand.isActive} label={`${brand.name} is active`} disabled={busy} onChange={(on) => void setActive(brand, on)} />
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Pencil} label={`Edit ${brand.name}`} onClick={() => setOpen(brand)} />
                <IconButton icon={Trash2} tone="red" label={`Remove ${brand.name}`} disabled={busy} onClick={() => remove(brand)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && <BrandWindow brand={open === 'new' ? undefined : open} onClose={() => setOpen(undefined)} onSaved={reload} />}
    </div>
  )
}

function BrandWindow({ brand, onClose, onSaved }: { brand?: BrandDto; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<Brand>({
    name: brand?.name ?? '',
    logo: brand?.logo ?? '',
    sortOrder: brand?.sortOrder ?? 0,
    isActive: brand?.isActive ?? true,
  })
  const set = (part: Partial<Brand>) => setForm((now) => ({ ...now, ...part }))
  const submit = async () => {
    const saved = await run(async () => {
      await save(form, brand?.id)
      await onSaved()
    })
    if (saved) onClose()
  }
  return (
    <Window title={brand ? 'Edit brand' : 'Add brand'} submit={brand ? 'Save changes' : 'Add brand'} isBlocked={busy} onClose={onClose} onSubmit={() => void submit()}>
      <Field label="Brand name">
        <input autoFocus required minLength={2} maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
      </Field>
      <ImageField label="Logo (optional)" folder="food/brands" value={form.logo} onChange={(logo) => set({ logo })} />
      <Field label="Order (0 shows first)">
        <input type="number" required min={0} max={10_000} value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={box} />
      </Field>
      <Tick on={form.isActive} label="Active" onChange={(isActive) => set({ isActive })} />
      <ActionError error={error} />
    </Window>
  )
}
