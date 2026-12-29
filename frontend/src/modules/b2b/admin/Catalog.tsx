import { useState } from 'react'
import { ListPlus, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { b2bBannerSchema, b2bCategorySchema, type B2bBanner, type B2bBannerInput, type B2bCategory, type B2bCategoryInput } from '@shared/contracts/b2b'
import { ActionError, AddButton, box, Cell, Field, IconButton, ImageField, plainButton, Switch, TableCard, Thumb, Toolbar, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api, save } from './api'

const categoriesSchema = z.array(b2bCategorySchema)
export const fetchCategories = () => api('/categories', categoriesSchema)
const actions = { label: 'Actions', className: 'text-right' }

export function CategoriesPage() {
  const state = useLoad(fetchCategories)
  return <LoadState {...state}>{(categories) => <Categories categories={categories} reload={state.reload} />}</LoadState>
}

const emptyCategory: B2bCategoryInput = { name: '', image: '', description: '', isActive: true, sortOrder: 0 }

function Categories({ categories, reload }: { categories: B2bCategory[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: B2bCategoryInput }>()
  const change = (patch: Partial<B2bCategoryInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: B2bCategoryInput, id?: string) =>
    run(async () => {
      await save('/categories', form, id)
      await reload()
      setOpen(undefined)
    })
  const addStart = () =>
    run(async () => {
      await api('/categories/start', categoriesSchema, { method: 'POST' })
      await reload()
    })
  return (
    <div className="space-y-6">
      <Toolbar note="The categories buyers see in the app and suppliers choose for their products.">
        <button type="button" disabled={busy} onClick={() => void addStart()} className={plainButton}>
          <ListPlus className="size-4" /> Add the 12 standard categories
        </button>
        <AddButton label="Add category" onClick={() => setOpen({ form: emptyCategory })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Category', 'Products', 'Order', 'Active', actions]} isEmpty={!categories.length} empty="No categories yet" emptyNote="Add the standard ones, or your own.">
        {categories.map(({ id, productCount, ...form }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3 font-medium text-slate-900"><Thumb src={form.image} name={form.name} /> {form.name}</div>
            </Cell>
            <Cell>{productCount}</Cell>
            <Cell>{form.sortOrder}</Cell>
            <Cell><Switch on={form.isActive} label={`${form.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} /></Cell>
            <Cell><div className="flex justify-end"><IconButton icon={Pencil} label={`Edit ${form.name}`} onClick={() => setOpen({ id, form })} /></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit category' : 'Add category'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <Field label="Name"><input className={box} required maxLength={120} value={open.form.name} onChange={(e) => change({ name: e.target.value })} /></Field>
          <ImageField label="Picture (square)" folder="b2b/categories" value={open.form.image} onChange={(image) => change({ image })} />
          <Field label="Description"><textarea className={box} rows={2} maxLength={300} value={open.form.description} onChange={(e) => change({ description: e.target.value })} /></Field>
          <Field label="Order" note="A smaller number comes first."><input className={box} type="number" min={0} value={open.form.sortOrder} onChange={(e) => change({ sortOrder: Number(e.target.value) })} /></Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/* ---------- Banners ---------- */

const fetchBanners = async () => {
  const [banners, categories] = await Promise.all([api('/banners', z.array(b2bBannerSchema)), fetchCategories()])
  return { banners, categories }
}
export function BannersPage() {
  const state = useLoad(fetchBanners)
  return <LoadState {...state}>{(data) => <Banners {...data} reload={state.reload} />}</LoadState>
}

const emptyBanner: B2bBannerInput = { title: '', subtitle: '', image: '', categoryId: null, isActive: true, sortOrder: 0 }

function Banners({ banners, categories, reload }: { banners: B2bBanner[]; categories: B2bCategory[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: B2bBannerInput }>()
  const change = (patch: Partial<B2bBannerInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: B2bBannerInput, id?: string) =>
    run(async () => {
      await save('/banners', form, id)
      await reload()
      setOpen(undefined)
    })
  const remove = (id: string) => {
    if (!window.confirm('Remove this banner? This cannot be undone.')) return
    void run(async () => {
      await api(`/banners/${id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note="The pictures that slide at the top of the B2B home page. Use a wide picture, 2 to 1.">
        <AddButton label="Add banner" onClick={() => setOpen({ form: emptyBanner })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Picture', 'Title', 'Opens', 'Active', actions]} isEmpty={!banners.length} empty="No banners yet">
        {banners.map(({ id, ...form }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell><img src={photoUrl(form.image)} alt="" className="h-14 w-28 rounded-xl object-cover" /></Cell>
            <Cell>{form.title || '—'}</Cell>
            <Cell>{categories.find((c) => c.id === form.categoryId)?.name ?? 'Nothing'}</Cell>
            <Cell><Switch on={form.isActive} label="Banner is active" disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} /></Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Pencil} label="Edit banner" onClick={() => setOpen({ id, form })} />
                <IconButton icon={Trash2} tone="red" label="Remove banner" disabled={busy} onClick={() => remove(id)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit banner' : 'Add banner'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy || !open.form.image}>
          <ImageField label="Picture" folder="b2b/banners" value={open.form.image} onChange={(image) => change({ image })} wide />
          <Field label="Title" note="Leave the words empty when the picture has its own."><input className={box} maxLength={80} value={open.form.title} onChange={(e) => change({ title: e.target.value })} /></Field>
          <Field label="Second line"><input className={box} maxLength={120} value={open.form.subtitle} onChange={(e) => change({ subtitle: e.target.value })} /></Field>
          <Field label="A tap opens">
            <select className={box} value={open.form.categoryId ?? ''} onChange={(e) => change({ categoryId: e.target.value || null })}>
              <option value="">Nothing</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Order" note="A smaller number comes first."><input className={box} type="number" min={0} value={open.form.sortOrder} onChange={(e) => change({ sortOrder: Number(e.target.value) })} /></Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
