import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { b2bStockItemInputSchema, b2bStockItemSchema, b2bUnits, gstRates, type B2bCategory, type B2bStockItem, type B2bStockItemInput } from '@shared/contracts/b2b'
import { ActionError, AddButton, box, Cell, Field, IconButton, ImageField, plainButton, SearchBox, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, save } from './api'
import { fetchCategories } from './Catalog'
import { Rupees } from './parts'

const fetchAll = async () => {
  const [items, categories] = await Promise.all([api('/stock', z.array(b2bStockItemSchema)), fetchCategories()])
  return { items, categories }
}
/** What Infinity sells to suppliers. */
export function StockPage() {
  const state = useLoad(fetchAll)
  return <LoadState {...state}>{(data) => <Stock {...data} reload={state.reload} />}</LoadState>
}

const emptyItem: B2bStockItemInput = {
  categoryId: '', name: '', brand: '', description: '', images: [], unit: 'piece', moq: 100, pricePaise: 0, tiers: [], gstPercent: 18, hsn: '', stock: 0, leadDays: 3, specs: [], isActive: true,
}

function Stock({ items, categories, reload }: { items: B2bStockItem[]; categories: B2bCategory[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ id?: string; form: B2bStockItemInput }>()
  const rows = items.filter((p) => has(query, p.name, p.brand, p.categoryName, p.hsn))
  const { shown, pager } = usePager(rows)
  const store = (form: B2bStockItemInput, id?: string) =>
    run(async () => {
      const checked = b2bStockItemInputSchema.safeParse(form)
      if (!checked.success) throw new Error(checked.error.issues[0]?.path[0] === 'categoryId' ? 'Choose a category.' : checked.error.issues[0]?.message)
      await save('/stock', checked.data, id)
      await reload()
      setOpen(undefined)
    })
  const inputOf = (item: B2bStockItem) => b2bStockItemInputSchema.parse({ ...item, stockBefore: item.stock })
  return (
    <div className="space-y-6">
      <Toolbar note="What Infinity sells to suppliers, with the smallest quantity they can buy. Suppliers then sell it to buyers at their own price.">
        <SearchBox label="Product, category or HSN" value={query} onChange={setQuery} />
        <AddButton label="Add product" onClick={() => setOpen({ form: { ...emptyItem, categoryId: categories[0]?.id ?? '' } })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Product', 'Price', 'Minimum order', 'Stock', 'Sold', 'Active', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No products yet" emptyNote="Add a category first, then the products suppliers can buy." footer={pager}>
        {shown.map((p) => (
          <tr key={p.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={p.images[0] ?? ''} name={p.name} />
                <div><p className="font-medium text-slate-900">{p.name}</p><p className="text-xs text-slate-500">{p.categoryName}</p></div>
              </div>
            </Cell>
            <Cell>{rupees(p.pricePaise)} / {p.unit}</Cell>
            <Cell>{p.moq.toLocaleString('en-IN')} {p.unit}</Cell>
            <Cell className={p.stock < p.moq ? 'text-rose-600' : ''}>{p.stock.toLocaleString('en-IN')}</Cell>
            <Cell>{p.soldCount.toLocaleString('en-IN')}</Cell>
            <Cell><Switch on={p.isActive} label={`${p.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...inputOf(p), isActive }, p.id)} /></Cell>
            <Cell><div className="flex justify-end"><IconButton icon={Pencil} label={`Edit ${p.name}`} onClick={() => setOpen({ id: p.id, form: inputOf(p) })} /></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window wide title={open.id ? 'Edit product' : 'Add product'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <ItemFields form={open.form} categories={categories} onChange={(patch) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })} />
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

function ItemFields({ form, categories, onChange }: { form: B2bStockItemInput; categories: B2bCategory[]; onChange: (patch: Partial<B2bStockItemInput>) => void }) {
  const number = (label: string, key: 'moq' | 'stock' | 'leadDays', note?: string) => (
    <Field label={label} note={note}><input className={box} type="number" min={key === 'moq' ? 1 : 0} required value={form[key]} onChange={(e) => onChange({ [key]: Number(e.target.value) })} /></Field>
  )
  const tier = (at: number, patch: Partial<B2bStockItemInput['tiers'][number]>) => onChange({ tiers: form.tiers.map((t, i) => (i === at ? { ...t, ...patch } : t)) })
  const spec = (at: number, patch: Partial<B2bStockItemInput['specs'][number]>) => onChange({ specs: form.specs.map((s, i) => (i === at ? { ...s, ...patch } : s)) })
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input className={box} required maxLength={120} value={form.name} onChange={(e) => onChange({ name: e.target.value })} /></Field>
        <Field label="Category">
          <select className={box} required value={form.categoryId} onChange={(e) => onChange({ categoryId: e.target.value })}>
            <option value="">Choose</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Brand"><input className={box} maxLength={80} value={form.brand} onChange={(e) => onChange({ brand: e.target.value })} /></Field>
        <Field label="Sold by">
          <select className={box} value={form.unit} onChange={(e) => onChange({ unit: e.target.value as B2bStockItemInput['unit'] })}>{b2bUnits.map((u) => <option key={u}>{u}</option>)}</select>
        </Field>
        <Rupees label={`Price of one ${form.unit}, before GST`} value={form.pricePaise} onChange={(pricePaise) => onChange({ pricePaise })} />
        {number('Minimum order for a supplier', 'moq')}
        {number('Stock', 'stock')}
        {number('Days until you ship', 'leadDays')}
        <Field label="GST"><select className={box} value={form.gstPercent} onChange={(e) => onChange({ gstPercent: Number(e.target.value) })}>{gstRates.map((g) => <option key={g} value={g}>{g}%</option>)}</select></Field>
        <Field label="HSN code"><input className={box} required inputMode="numeric" maxLength={8} value={form.hsn} onChange={(e) => onChange({ hsn: e.target.value })} /></Field>
      </div>
      <Field label="Description"><textarea className={box} rows={3} maxLength={3000} value={form.description} onChange={(e) => onChange({ description: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        {form.images.map((image, i) => (
          <ImageField key={image} label={`Photo ${i + 1}`} folder="b2b/products" value={image} onChange={(next) => onChange({ images: form.images.map((one, at) => (at === i ? next : one)).filter(Boolean) })} />
        ))}
        {form.images.length < 8 && <ImageField key={`new-${form.images.length}`} label="Add a photo" folder="b2b/products" value="" onChange={(next) => next && onChange({ images: [...form.images, next] })} />}
      </div>
      <Rows label="Bulk prices" add="Add a bulk price" isFull={form.tiers.length >= 6} onAdd={() => onChange({ tiers: [...form.tiers, { minQuantity: (form.tiers.at(-1)?.minQuantity ?? form.moq) * 2, pricePaise: form.pricePaise }] })}>
        {form.tiers.map((t, i) => (
          <Removable key={i} label="Remove this bulk price" onRemove={() => onChange({ tiers: form.tiers.filter((_, at) => at !== i) })}>
            <Field label={`From (${form.unit})`}><input className={box} type="number" min={1} value={t.minQuantity} onChange={(e) => tier(i, { minQuantity: Number(e.target.value) })} /></Field>
            <Rupees label="Price of one" value={t.pricePaise} onChange={(pricePaise) => tier(i, { pricePaise })} />
          </Removable>
        ))}
      </Rows>
      <Rows label="Specifications" add="Add a specification" isFull={form.specs.length >= 20} onAdd={() => onChange({ specs: [...form.specs, { label: '', value: '' }] })}>
        {form.specs.map((s, i) => (
          <Removable key={i} label="Remove this specification" onRemove={() => onChange({ specs: form.specs.filter((_, at) => at !== i) })}>
            <Field label="Name"><input className={box} maxLength={60} value={s.label} onChange={(e) => spec(i, { label: e.target.value })} /></Field>
            <Field label="Value"><input className={box} maxLength={200} value={s.value} onChange={(e) => spec(i, { value: e.target.value })} /></Field>
          </Removable>
        ))}
      </Rows>
    </>
  )
}

const Rows = ({ label, add, isFull, onAdd, children }: { label: string; add: string; isFull: boolean; onAdd: () => void; children: React.ReactNode }) => (
  <div className="space-y-3">
    <p className="text-sm font-medium text-slate-700">{label}</p>
    {children}
    {!isFull && <button type="button" className={plainButton} onClick={onAdd}>{add}</button>}
  </div>
)
const Removable = ({ label, onRemove, children }: { label: string; onRemove: () => void; children: React.ReactNode }) => (
  <div className="flex items-end gap-3">
    <div className="grid flex-1 grid-cols-2 gap-3">{children}</div>
    <IconButton icon={Trash2} tone="red" label={label} onClick={onRemove} />
  </div>
)
