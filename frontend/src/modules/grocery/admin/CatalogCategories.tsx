import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { categorySchema, type CategoryInput } from '@shared/contracts/grocery'
import type { AdminCategoryDto } from '@shared/contracts/grocery/products'
import { printTable } from '../../../admin/exports'
import {
  ActionError, AddButton, box, Cell, ExportButton, Field, IconButton, ImageField, SearchBox, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { asTree, fetchCategories, pathOf } from './catalogParts'
import { api } from './parts'
import { ConfirmWindow } from './SellerParts'

const save = (body: CategoryInput, id?: string) => api(id ? `/categories/${id}` : '/categories', categorySchema, { method: id ? 'PUT' : 'POST', body })

export function CategoriesPage() {
  const state = useLoad(fetchCategories)
  return <LoadState {...state}>{(categories) => <Categories categories={categories} onDone={state.reload} />}</LoadState>
}

function Categories({ categories, onDone }: { categories: AdminCategoryDto[]; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<{ action: 'save'; category?: AdminCategoryDto } | { action: 'delete'; category: AdminCategoryDto }>()
  const query = search.trim().toLowerCase()
  const rows = asTree(categories).filter((category) => pathOf(categories, category).toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const close = () => setOpen(undefined)

  const setActive = (category: AdminCategoryDto, isActive: boolean) =>
    void run(async () => {
      const { name, parentId, image, sortOrder } = category
      await save({ name, parentId, image, sortOrder, isActive }, category.id)
      await onDone()
    })
  const print = () =>
    printTable(
      'Categories',
      ['Category', 'Products', 'Sub-categories', 'Order', 'Status'],
      rows.map((c) => [pathOf(categories, c), String(c.productCount), String(c.subCount), String(c.sortOrder), c.isActive ? 'Active' : 'Off'])
    )

  return (
    <div className="space-y-6">
      <Toolbar note="Every seller uses these categories. Customers see the ones that are switched on.">
        <SearchBox label="Search categories" value={search} onChange={setSearch} />
        <ExportButton disabled={!rows.length} onClick={print} />
        <AddButton label="Add Category" onClick={() => setOpen({ action: 'save' })} />
      </Toolbar>
      <ActionError error={error} />
      <TableCard
        columns={['Category', 'Order', 'Status', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!rows.length}
        empty="No categories found"
        emptyNote="Try a different search or create a new category."
        footer={pager}
      >
        {shown.map((category) => (
          <tr key={category.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={category.image} name={category.name} />
                <div>
                  <p className="font-semibold text-slate-900">{pathOf(categories, category)}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Items linked: {category.productCount.toLocaleString('en-IN')}
                    {category.subCount > 0 && ` · Sub-categories: ${category.subCount}`}
                  </p>
                </div>
              </div>
            </Cell>
            <Cell>{category.sortOrder}</Cell>
            <Cell>
              <Switch on={category.isActive} disabled={busy} label={`${category.name} is active`} onChange={(on) => setActive(category, on)} />
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Pencil} label={`Edit ${category.name}`} onClick={() => setOpen({ action: 'save', category })} />
                <IconButton icon={Trash2} tone="red" label={`Delete ${category.name}`} onClick={() => setOpen({ action: 'delete', category })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open?.action === 'save' && <CategoryWindow category={open.category} categories={categories} onClose={close} onSaved={onDone} />}
      {open?.action === 'delete' && (
        <ConfirmWindow
          title={`Delete ${open.category.name}?`}
          note="Only a category without products and sub-categories can be deleted. To hide it from customers, switch it off."
          submit="Delete"
          onClose={close}
          onConfirm={async () => {
            await api(`/catalog/categories/${open.category.id}`, z.object({ id: z.uuid() }), { method: 'DELETE' })
            await onDone()
          }}
        />
      )}
    </div>
  )
}

function CategoryWindow({
  category,
  categories,
  onClose,
  onSaved,
}: {
  category?: AdminCategoryDto
  categories: AdminCategoryDto[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<CategoryInput>({
    name: category?.name ?? '',
    parentId: category?.parentId ?? null,
    image: category?.image ?? '',
    isActive: category?.isActive ?? true,
    sortOrder: category?.sortOrder ?? 0,
  })
  const set = (part: Partial<CategoryInput>) => setForm({ ...form, ...part })
  const hasSubs = Boolean(category?.subCount)
  const submit = async () => {
    const isSaved = await run(async () => {
      await save(form, category?.id)
      await onSaved()
    })
    if (isSaved) onClose()
  }

  return (
    <Window title={category ? 'Edit Category' : 'Add Category'} onClose={onClose} onSubmit={() => void submit()} submit={category ? 'Update' : 'Create'} isBlocked={busy || !form.image}>
      <Field label="Category Name">
        <input autoFocus required minLength={2} maxLength={60} placeholder="Enter category name" value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
      </Field>
      <Field
        label="Parent category (optional)"
        note={
          hasSubs
            ? 'This category has sub-categories, so it stays at the top level.'
            : 'Pick one to make this a sub-category, like Milk under Dairy. Only two levels are supported.'
        }
      >
        <select disabled={hasSubs} value={form.parentId ?? ''} onChange={(e) => set({ parentId: e.target.value || null })} className={box}>
          <option value="">None: this is a top-level category</option>
          {categories
            .filter((parent) => !parent.parentId && parent.id !== category?.id)
            .map((parent) => (
              <option key={parent.id} value={parent.id}>
                {parent.name}
              </option>
            ))}
        </select>
      </Field>
      <ImageField label="Category Image *" folder="grocery/categories" value={form.image} onChange={(image) => set({ image })} />
      <Field label="Order" note="The lowest number comes first in the app.">
        <input type="number" required min={0} max={10_000} value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={box} />
      </Field>
      <span className="flex items-center gap-3 font-medium text-slate-700">
        <Switch on={form.isActive} label="Active Status" onChange={(isActive) => set({ isActive })} /> Active Status
      </span>
      <ActionError error={error} />
    </Window>
  )
}
