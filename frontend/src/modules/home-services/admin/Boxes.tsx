import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { hsCategoriesSchema, type HsCategory, type HsCategoryInput } from '@shared/contracts/home-services'
import { ActionError, AddButton, box, Cell, Field, IconButton, ImageField, Pill, Switch, TableCard, Thumb, Toolbar, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, save } from './api'

const fetchCategories = () => api('/categories', hsCategoriesSchema)

export function BoxesPage() {
  const state = useLoad(fetchCategories)
  return <LoadState {...state}>{(categories) => <Boxes categories={categories} reload={state.reload} />}</LoadState>
}

type Form = Omit<HsCategoryInput, 'parentId'> & { categoryIds: string[] }
const emptyBox: Form = { name: '', image: '', bannerImage: '', description: '', badge: '', isActive: true, isComingSoon: false, sortOrder: 0, categoryIds: [] }

/** A box is a tile on the first page of the app that opens several categories, such as "Electrician / Plumber". */
function Boxes({ categories, reload }: { categories: HsCategory[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: Form }>()
  const inside = (id: string) => categories.filter((c) => c.parentId === id)
  const boxes = categories.filter((c) => inside(c.id).length > 0)
  const choices = categories.filter((c) => !boxes.includes(c))
  const nameOf = (id: string | null) => categories.find((c) => c.id === id)?.name
  const change = (patch: Partial<Form>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const formOf = ({ id, name, image, bannerImage, description, badge, isActive, isComingSoon, sortOrder }: HsCategory): Form => ({
    name, image, bannerImage, description, badge, isActive, isComingSoon, sortOrder, categoryIds: inside(id).map((c) => c.id),
  })
  const store = (form: Form, id?: string) =>
    run(async () => {
      await save('/boxes', form, id)
      await reload()
      setOpen(undefined)
    })
  const remove = (item: HsCategory) => {
    if (!window.confirm(`Remove the box "${item.name}"? Its categories stay and go back to the first page.`)) return
    void run(async () => {
      await api(`/boxes/${item.id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }
  const move = (from: number, to: number) => {
    const order = [...boxes]
    order.splice(to, 0, ...order.splice(from, 1))
    void run(async () => {
      for (const [i, item] of order.entries()) if (item.sortOrder !== i) await save('/boxes', { ...formOf(item), sortOrder: i }, item.id)
      await reload()
    })
  }

  return (
    <div className="space-y-6">
      <Toolbar note="A box is a tile on the first page of the app that opens several categories, such as Electrician / Plumber.">
        <AddButton label="Add category box" onClick={() => setOpen({ form: { ...emptyBox, sortOrder: boxes.length } })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['Order', 'Box', 'Categories inside', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!boxes.length}
        empty="No category boxes yet"
        emptyNote="Add a box and choose the categories that open from it."
      >
        {boxes.map((item, i) => (
          <tr key={item.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex">
                <IconButton icon={ArrowUp} tone="grey" label={`Move ${item.name} up`} disabled={busy || i === 0} onClick={() => move(i, i - 1)} />
                <IconButton icon={ArrowDown} tone="grey" label={`Move ${item.name} down`} disabled={busy || i === boxes.length - 1} onClick={() => move(i, i + 1)} />
              </div>
            </Cell>
            <Cell>
              <div className="flex items-center gap-3 font-medium text-slate-900">
                <Thumb src={item.image} name={item.name} /> {item.name}
                {item.isComingSoon && <Pill tone="amber">Coming soon</Pill>}
              </div>
            </Cell>
            <Cell>
              <div className="flex max-w-md flex-wrap gap-1.5">
                {inside(item.id).map((c) => <Pill key={c.id}>{c.name}</Pill>)}
              </div>
            </Cell>
            <Cell>
              <Switch on={item.isActive} label={`${item.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...formOf(item), isActive }, item.id)} />
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Pencil} label={`Edit ${item.name}`} onClick={() => setOpen({ id: item.id, form: formOf(item) })} />
                <IconButton icon={Trash2} tone="red" label={`Remove ${item.name}`} disabled={busy} onClick={() => remove(item)} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window
          title={open.id ? 'Edit category box' : 'Add category box'}
          onClose={() => setOpen(undefined)}
          onSubmit={() => void store(open.form, open.id)}
          isBlocked={busy || !open.form.categoryIds.length}
        >
          <Field label="Name of the box">
            <input className={box} required minLength={2} maxLength={80} placeholder="Such as Cleaning Services" value={open.form.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          <ImageField label="Picture (square)" folder="home-services/categories" value={open.form.image} onChange={(image) => change({ image })} />
          <fieldset className="space-y-2 text-sm">
            <legend className="font-medium text-slate-700">Categories inside ({open.form.categoryIds.length} chosen)</legend>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-2xl border border-slate-300 p-2">
              {choices.map((c) => {
                const isChosen = open.form.categoryIds.includes(c.id)
                const other = c.parentId !== null && c.parentId !== open.id ? nameOf(c.parentId) : undefined
                return (
                  <label key={c.id} className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${isChosen ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                    <input
                      type="checkbox"
                      checked={isChosen}
                      onChange={() => change({ categoryIds: isChosen ? open.form.categoryIds.filter((id) => id !== c.id) : [...open.form.categoryIds, c.id] })}
                    />
                    <Thumb src={c.image} name={c.name} className="size-8" />
                    <span className="text-slate-800">{c.name}</span>
                    {!c.isActive && <Pill>Off</Pill>}
                    {other && <Pill tone="amber">{isChosen ? `Moves from ${other}` : `Now in ${other}`}</Pill>}
                  </label>
                )
              })}
            </div>
            <p className="text-xs text-slate-500">Choose at least one. A category can be in one box only.</p>
          </fieldset>
          <Field label="Small badge" note="Such as New or Sale. Leave empty for none.">
            <input className={box} maxLength={20} value={open.form.badge} onChange={(e) => change({ badge: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={open.form.isActive} onChange={(e) => change({ isActive: e.target.checked })} /> Active
          </label>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
