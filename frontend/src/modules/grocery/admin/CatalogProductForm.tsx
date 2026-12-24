import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { CategoryDto } from '@shared/contracts/grocery'
import type { AdminProductDto, AdminProductInput } from '@shared/contracts/grocery/products'
import { ActionError, box, Field, IconButton, ImageField, smallButton, Switch, useAction, Window } from '../../../admin/look'
import { CategoryOptions } from './catalogParts'
import { inForm, toPaise } from './parts'

/** One pack size as it is typed. `had` is the count the window opened with. */
type Pack = { key: number; id?: string; label: string; price: string; mrp: string; stock: string; low: string; sku: string; had?: string }
const emptyPack = (key: number): Pack => ({ key, label: '', price: '', mrp: '', stock: '', low: '', sku: '' })
const shown = (value: number | null) => (value === null ? '' : String(value))
const packsOf = (product: AdminProductDto): Pack[] =>
  product.packs.map((pack, key) => ({
    key,
    id: pack.id,
    label: pack.label,
    price: inForm(pack.pricePaise),
    mrp: pack.mrpPaise ? inForm(pack.mrpPaise) : '',
    stock: shown(pack.stock),
    low: shown(pack.lowStockAt),
    sku: pack.sku,
    had: shown(pack.stock),
  }))
const countIn = (text: string) => (text === '' ? null : Number(text))

/** A product an admin saves is live at once. */
export function ProductForm({
  product,
  sellers,
  categories,
  onClose,
  onSave,
}: {
  product?: AdminProductDto
  sellers: { id: string; name: string }[]
  categories: CategoryDto[]
  onClose: () => void
  onSave: (body: AdminProductInput, id?: string) => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState({
    storeId: product?.storeId ?? '',
    categoryId: product?.categoryId ?? '',
    name: product?.name ?? '',
    brand: product?.brand ?? '',
    description: product?.description ?? '',
    image: product?.image ?? '',
    isAvailable: product?.isAvailable ?? true,
  })
  const [packs, setPacks] = useState(() => (product ? packsOf(product) : [emptyPack(0)]))
  const set = (part: Partial<typeof form>) => setForm({ ...form, ...part })
  const setPack = (key: number, part: Partial<Pack>) => setPacks(packs.map((pack) => (pack.key === key ? { ...pack, ...part } : pack)))

  const save = async () => {
    const body: AdminProductInput = {
      ...form,
      packs: packs.map(({ id, label, price, mrp, stock, low, sku, had }) => ({
        id,
        label,
        pricePaise: toPaise(price || '0'),
        mrpPaise: toPaise(mrp || '0'),
        lowStockAt: countIn(low),
        sku,
        // Only a count that was typed is sent, so what was sold since the window opened is not put back.
        ...(stock === had ? {} : { stock: countIn(stock) }),
      })),
    }
    if (await run(() => onSave(body, product?.id))) onClose()
  }

  const cell = (pack: Pack, label: string, name: 'label' | 'price' | 'mrp' | 'stock' | 'low' | 'sku', props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="text-xs font-medium text-slate-600">
      {label}
      <input value={pack[name]} onChange={(e) => setPack(pack.key, { [name]: e.target.value })} className={`${box} mt-1 px-3 py-2`} {...props} />
    </label>
  )
  const whole = { type: 'number', min: 0, max: 100_000, step: 1 }

  return (
    <Window title={product ? 'Edit Product' : 'Add Product'} note={product?.name} wide onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : product ? 'Update' : 'Create'} isBlocked={busy}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Seller" note={product && 'A product stays with its seller.'}>
          <select required disabled={Boolean(product)} value={form.storeId} onChange={(e) => set({ storeId: e.target.value })} className={box}>
            <option value="">Select seller</option>
            {sellers.map((seller) => (
              <option key={seller.id} value={seller.id}>
                {seller.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select required value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })} className={box}>
            <option value="">Select category</option>
            <CategoryOptions categories={categories} />
          </select>
        </Field>
        <Field label="Product Name">
          <input required minLength={2} maxLength={120} value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
        </Field>
        <Field label="Brand (optional)">
          <input maxLength={60} value={form.brand} onChange={(e) => set({ brand: e.target.value })} className={box} />
        </Field>
      </div>
      <Field label="Description">
        <textarea rows={3} maxLength={500} value={form.description} onChange={(e) => set({ description: e.target.value })} className={box} />
      </Field>
      <ImageField label="Photo" folder="grocery/products" value={form.image} onChange={(image) => set({ image })} />

      <section className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-slate-900">Pack sizes</p>
            <p className="text-xs text-slate-500">Customers pick a size; each has its own price and stock. Orders reduce the stock. Leave it empty to sell without a limit.</p>
          </div>
          <button type="button" disabled={packs.length >= 10} onClick={() => setPacks([...packs, emptyPack(Math.max(...packs.map((p) => p.key)) + 1)])} className={`${smallButton} inline-flex shrink-0 items-center gap-1`}>
            <Plus className="size-3.5" /> Add size
          </button>
        </div>
        {packs.map((pack) => (
          <div key={pack.key} className="grid grid-cols-2 items-end gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_1.2fr_auto]">
            {cell(pack, 'Pack size', 'label', { required: true, maxLength: 40, placeholder: '500 g' })}
            {cell(pack, 'Price (₹)', 'price', { type: 'number', required: true, min: 0.01, step: 0.01 })}
            {cell(pack, 'MRP (₹)', 'mrp', { type: 'number', min: 0, step: 0.01 })}
            {cell(pack, 'In stock', 'stock', { ...whole, placeholder: 'No limit' })}
            {cell(pack, 'Warn at', 'low', { ...whole, placeholder: '5' })}
            {cell(pack, 'SKU', 'sku', { maxLength: 60 })}
            <IconButton icon={Trash2} tone="red" label={`Remove ${pack.label || 'pack size'}`} disabled={packs.length === 1} onClick={() => setPacks(packs.filter((p) => p !== pack))} />
          </div>
        ))}
      </section>
      <span className="flex items-center gap-3 font-medium text-slate-700">
        <Switch on={form.isAvailable} label="Available" onChange={(isAvailable) => set({ isAvailable })} /> Available
      </span>
      <ActionError error={error} />
    </Window>
  )
}
