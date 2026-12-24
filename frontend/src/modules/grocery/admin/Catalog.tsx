import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { adminStoreSchema, categorySchema, productSchema, type CategoryDto, type CategoryInput, type ProductDto, type ProductInput } from '@shared/contracts/grocery'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, button, control, DataTable, Drawer, Field, inForm, Photo, rupees, smallButton, toPaise, useAction } from './parts'

const fetchCategories = () => api('/categories', z.array(categorySchema))
const fetchCatalog = async () => {
  const [stores, categories, products] = await Promise.all([
    api('/stores', z.array(adminStoreSchema)),
    fetchCategories(),
    api('/products', z.array(productSchema)),
  ])
  return { stores, categories, products }
}
type Catalog = Awaited<ReturnType<typeof fetchCatalog>>

/** "Dairy › Milk" */
const pathOf = (categories: CategoryDto[], id: string | null): string => {
  const category = categories.find((c) => c.id === id)
  if (!category) return ''
  return category.parentId ? `${pathOf(categories, category.parentId)} › ${category.name}` : category.name
}
/** Each main category followed by its sub-categories. */
const asTree = (categories: CategoryDto[]) =>
  categories.filter((c) => !c.parentId).flatMap((main) => [main, ...categories.filter((c) => c.parentId === main.id)])

const CategoryOptions = ({ categories }: { categories: CategoryDto[] }) =>
  asTree(categories).map((c) => (
    <option key={c.id} value={c.id}>
      {pathOf(categories, c.id)}
    </option>
  ))

/* ---------- Categories ---------- */

const blank = { name: '', image: '', parentId: '', sortOrder: '0' }

export function CategoriesPage() {
  const state = useLoad(fetchCategories)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(blank)
  const [editing, setEditing] = useState<string>()
  const set = (change: Partial<typeof blank>) => setForm({ ...form, ...change })

  const save = (body: CategoryInput, id?: string) =>
    run(async () => {
      await api(`/categories${id ? `/${id}` : ''}`, categorySchema, { method: id ? 'PUT' : 'POST', body })
      await state.reload()
    })
  async function submit(event: FormEvent) {
    event.preventDefault()
    const isActive = state.data?.find((c) => c.id === editing)?.isActive ?? true
    const body = { ...form, parentId: form.parentId || null, sortOrder: Number(form.sortOrder), isActive }
    if (await save(body, editing)) {
      setForm(blank)
      setEditing(undefined)
    }
  }

  return (
    <LoadState {...state}>
      {(categories) => (
        <>
          <Section title={editing ? 'Change category' : 'Add a category'} note="All stores use these. A category can have sub-categories, one level deep.">
            <form onSubmit={submit} className="grid items-end gap-4 md:grid-cols-[1fr_1fr_1fr_7rem_auto]">
              <Field label="Name">
                <input required minLength={2} value={form.name} onChange={(e) => set({ name: e.target.value })} className={control} />
              </Field>
              <Field label="Inside">
                <select value={form.parentId} onChange={(e) => set({ parentId: e.target.value })} className={control}>
                  <option value="">Main category</option>
                  {categories
                    .filter((c) => !c.parentId && c.id !== editing)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Image link (optional)">
                <input type="url" placeholder="https://" value={form.image} onChange={(e) => set({ image: e.target.value })} className={control} />
              </Field>
              <Field label="Order">
                <input type="number" min={0} required value={form.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} className={control} />
              </Field>
              <button type="submit" disabled={busy} className={button}>
                {editing ? 'Save' : 'Add'}
              </button>
            </form>
            <ActionError error={error} />
          </Section>
          <DataTable
            columns={['Image', 'Category', 'Order', 'Active', 'Action']}
            rows={asTree(categories).map(({ id, ...category }) => ({
              key: id,
              search: pathOf(categories, id),
              cells: [
                <Photo src={category.image} />,
                pathOf(categories, id),
                category.sortOrder,
                <Switch
                  label={`${category.name} is active`}
                  checked={category.isActive}
                  disabled={busy}
                  onChange={(isActive) => void save({ ...category, isActive }, id)}
                />,
                <button
                  type="button"
                  className={smallButton}
                  onClick={() => {
                    setEditing(id)
                    setForm({ name: category.name, image: category.image, parentId: category.parentId ?? '', sortOrder: String(category.sortOrder) })
                  }}
                >
                  Edit
                </button>,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

/* ---------- Products ---------- */

const saveProduct = (body: ProductInput, id?: string) =>
  api(`/products${id ? `/${id}` : ''}`, productSchema, { method: id ? 'PUT' : 'POST', body })

const packsText = (product: ProductDto) =>
  product.packs.map((p) => `${p.label} ${rupees(p.pricePaise)}`).join(', ')

export function ProductsPage() {
  const state = useLoad(fetchCatalog)
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<ProductDto | 'new'>()
  return (
    <LoadState {...state}>
      {(catalog) => {
        const storeOf = (id: string) => catalog.stores.find((s) => s.id === id)?.name ?? ''
        const canAdd = catalog.stores.length > 0 && catalog.categories.length > 0
        return (
          <>
            {!canAdd && <p className="text-sm text-neutral-500">Add a store and a category first. Then you can add products.</p>}
            <ActionError error={error} />
            <DataTable
              columns={['Image', 'Product', 'Store', 'Category', 'Pack sizes', 'Available', 'Action']}
              tools={
                <button type="button" disabled={!canAdd} className={button} onClick={() => setOpen('new')}>
                  Add product
                </button>
              }
              rows={catalog.products.map((product) => ({
                key: product.id,
                search: `${product.name} ${product.brand} ${storeOf(product.storeId)}`,
                cells: [
                  <Photo src={product.image} />,
                  [product.brand, product.name].filter(Boolean).join(' '),
                  storeOf(product.storeId),
                  pathOf(catalog.categories, product.categoryId),
                  packsText(product),
                  <Switch
                    label={`${product.name} is available`}
                    checked={product.isAvailable}
                    disabled={busy}
                    onChange={(isAvailable) =>
                      void run(async () => {
                        await saveProduct({ ...product, isAvailable }, product.id)
                        await state.reload()
                      })
                    }
                  />,
                  <button type="button" className={smallButton} onClick={() => setOpen(product)}>
                    Edit
                  </button>,
                ],
              }))}
            />
            {open && (
              <ProductForm
                catalog={catalog}
                product={open === 'new' ? undefined : open}
                onClose={() => setOpen(undefined)}
                onSaved={async () => {
                  await state.reload()
                  setOpen(undefined)
                }}
              />
            )}
          </>
        )
      }}
    </LoadState>
  )
}

type PackRow = { key: number; id?: string; label: string; price: string; mrp: string; stock: string }
const emptyPack = (key: number): PackRow => ({ key, label: '', price: '', mrp: '', stock: '' })

function ProductForm({ catalog, product, onClose, onSaved }: { catalog: Catalog; product?: ProductDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [packs, setPacks] = useState<PackRow[]>(
    product?.packs.map((p, key) => ({
      key,
      id: p.id,
      label: p.label,
      price: inForm(p.pricePaise),
      mrp: p.mrpPaise ? inForm(p.mrpPaise) : '',
      stock: p.stock === null ? '' : String(p.stock),
    })) ?? [emptyPack(0)]
  )
  const change = (key: number, now: Partial<PackRow>) => setPacks(packs.map((p) => (p.key === key ? { ...p, ...now } : p)))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '')
    const body: ProductInput = {
      storeId: text('storeId'),
      categoryId: text('categoryId'),
      name: text('name'),
      brand: text('brand'),
      description: text('description'),
      image: text('image'),
      isAvailable: product?.isAvailable ?? true,
      packs: packs.map(({ id, label, price, mrp, stock }) => ({
        id,
        label,
        pricePaise: toPaise(price || '0'),
        mrpPaise: toPaise(mrp || '0'),
        stock: stock === '' ? null : Number(stock),
      })),
    }
    void run(async () => {
      await saveProduct(body, product?.id)
      await onSaved()
    })
  }

  return (
    <Drawer title={product ? `Edit ${product.name}` : 'Add product'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Store">
          <select name="storeId" required defaultValue={product?.storeId} className={control}>
            {catalog.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select name="categoryId" required defaultValue={product?.categoryId} className={control}>
            <CategoryOptions categories={catalog.categories} />
          </select>
        </Field>
        <Field label="Product name">
          <input name="name" required minLength={2} defaultValue={product?.name} className={control} />
        </Field>
        <Field label="Brand (optional)">
          <input name="brand" defaultValue={product?.brand} className={control} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Image link (optional)">
            <input name="image" type="url" placeholder="https://" defaultValue={product?.image} className={control} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description (optional)">
            <textarea name="description" rows={2} maxLength={500} defaultValue={product?.description} className={`${control} h-auto py-2`} />
          </Field>
        </div>
        <fieldset className="space-y-3 sm:col-span-2">
          <legend className="mb-2 font-medium">Pack sizes. Leave the stock empty when it is not counted.</legend>
          {packs.map((pack) => (
            <div key={pack.key} className="grid grid-cols-[1.4fr_1fr_1fr_1fr_auto] gap-2">
              <input aria-label="Pack size" placeholder="500 g" required value={pack.label} onChange={(e) => change(pack.key, { label: e.target.value })} className={control} />
              <input aria-label="Price in rupees" placeholder="Price ₹" type="number" min={0.01} step={0.01} required value={pack.price} onChange={(e) => change(pack.key, { price: e.target.value })} className={control} />
              <input aria-label="MRP in rupees" placeholder="MRP ₹" type="number" min={0} step={0.01} value={pack.mrp} onChange={(e) => change(pack.key, { mrp: e.target.value })} className={control} />
              <input aria-label="Stock" placeholder="Stock" type="number" min={0} step={1} value={pack.stock} onChange={(e) => change(pack.key, { stock: e.target.value })} className={control} />
              <button type="button" disabled={packs.length === 1} className={smallButton} onClick={() => setPacks(packs.filter((p) => p !== pack))}>
                Remove
              </button>
            </div>
          ))}
          <button type="button" disabled={packs.length === 10} className={smallButton} onClick={() => setPacks([...packs, emptyPack(Math.max(...packs.map((p) => p.key)) + 1)])}>
            Add pack size
          </button>
        </fieldset>
        <div className="space-y-3 sm:col-span-2">
          <ActionError error={error} />
          <button type="submit" disabled={busy} className={button}>
            Save
          </button>
        </div>
      </form>
    </Drawer>
  )
}

/* ---------- Stock ---------- */

/** At or below this it is shown as low. */
const LOW = 5

function Stock({ show = () => true }: { show?: (stock: number | null) => boolean }) {
  return (
    <LoadState {...useLoad(fetchCatalog)}>
      {({ products, stores }) => (
        <DataTable
          columns={['Product', 'Pack size', 'Store', 'In stock', 'Status']}
          rows={products.flatMap((product) =>
            product.packs
              .filter((pack) => show(pack.stock))
              .map((pack) => {
                const store = stores.find((s) => s.id === product.storeId)?.name ?? ''
                const status = pack.stock === null ? 'not counted' : pack.stock === 0 ? 'out of stock' : pack.stock <= LOW ? 'low' : 'on'
                return {
                  key: pack.id,
                  search: `${product.name} ${store}`,
                  cells: [product.name, pack.label, store, pack.stock ?? '—', <Badge value={status === 'on' ? 'in stock' : status} />],
                }
              })
          )}
        />
      )}
    </LoadState>
  )
}
export const StockPage = () => <Stock />
export const LowStockPage = () => <Stock show={(stock) => stock !== null && stock > 0 && stock <= LOW} />
export const OutOfStockPage = () => <Stock show={(stock) => stock === 0} />
