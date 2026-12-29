import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import {
  hsCategoriesSchema,
  hsGroupsSchema,
  hsServicesSchema,
  type HsCategory,
  type HsCategoryInput,
  type HsGroup,
  type HsGroupInput,
  type HsOption,
  type HsService,
  hsDetailsSchema,
  type HsDetails,
} from '@shared/contracts/home-services'
import {
  ActionError, AddButton, box, Cell, Field, IconButton, ImageField, Pill, SearchBox, smallControl, Switch, TableCard, Thumb, Toolbar, useAction,
  usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, save } from './api'
import { Blocks } from './Editor'

/* ---------- Categories ---------- */

const fetchCategories = () => api('/categories', hsCategoriesSchema)

export function CategoriesPage() {
  const state = useLoad(fetchCategories)
  return <LoadState {...state}>{(categories) => <Categories categories={categories} reload={state.reload} />}</LoadState>
}

const emptyCategory: HsCategoryInput = { name: '', image: '', bannerImage: '', description: '', badge: '', isActive: true, isComingSoon: false, sortOrder: 0, parentId: null }

function Categories({ categories, reload }: { categories: HsCategory[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: HsCategoryInput }>()
  const change = (patch: Partial<HsCategoryInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: HsCategoryInput, id?: string) =>
    run(async () => {
      await save('/categories', form, id)
      await reload()
      setOpen(undefined)
    })

  return (
    <div className="space-y-6">
      <Toolbar note="The tiles on the first page of Home Service & Repairs in the customer app.">
        <AddButton label="Add category" onClick={() => setOpen({ form: emptyCategory })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['Category', 'Services', 'Order', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!categories.length}
        empty="No categories yet"
        emptyNote="Add the first one, then add its services."
      >
        {categories.map(({ id, serviceCount, ...form }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3 font-medium text-slate-900">
                <Thumb src={form.image} name={form.name} /> {form.name}
                {form.isComingSoon && <Pill tone="amber">Coming soon</Pill>}
                {form.parentId && <Pill>in {categories.find((c) => c.id === form.parentId)?.name}</Pill>}
              </div>
            </Cell>
            <Cell>{serviceCount}</Cell>
            <Cell>{form.sortOrder}</Cell>
            <Cell>
              <Switch on={form.isActive} label={`${form.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} />
            </Cell>
            <Cell>
              <div className="flex justify-end">
                <IconButton icon={Pencil} label={`Edit ${form.name}`} onClick={() => setOpen({ id, form })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit category' : 'Add category'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <Field label="Name">
            <input className={box} required maxLength={80} value={open.form.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          <ImageField label="Picture (square)" folder="home-services/categories" value={open.form.image} onChange={(image) => change({ image })} />
          <ImageField label="Wide picture at the top of its page" folder="home-services/categories" value={open.form.bannerImage} onChange={(bannerImage) => change({ bannerImage })} wide />
          <Field label="Description">
            <textarea className={box} rows={2} maxLength={1000} value={open.form.description} onChange={(e) => change({ description: e.target.value })} />
          </Field>
          <Field label="Inside the box" note="Make a new box under Category Boxes.">
            <select className={box} value={open.form.parentId ?? ''} onChange={(e) => change({ parentId: e.target.value || null })}>
              <option value="">No box: shown on the first page</option>
              {categories.filter((c) => c.id !== open.id && categories.some((inside) => inside.parentId === c.id)).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Small badge" note="Such as New or Sale. Leave empty for none.">
            <input className={box} maxLength={20} value={open.form.badge} onChange={(e) => change({ badge: e.target.value })} />
          </Field>
          <Field label="Order" note="A smaller number comes first.">
            <input className={box} type="number" min={0} value={open.form.sortOrder} onChange={(e) => change({ sortOrder: Number(e.target.value) })} />
          </Field>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={open.form.isComingSoon} onChange={(e) => change({ isComingSoon: e.target.checked })} /> Coming soon (shown, but nothing can be booked)
          </label>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/* ---------- Services ---------- */

const fetchCatalogue = async () => {
  const [categories, groups, services] = await Promise.all([
    fetchCategories(),
    api('/groups', hsGroupsSchema),
    api('/services', hsServicesSchema),
  ])
  return { categories, groups, services }
}

export function ServicesPage() {
  const state = useLoad(fetchCatalogue)
  return <LoadState {...state}>{(data) => <Services {...data} reload={state.reload} />}</LoadState>
}

/** The form as typed: prices in rupees, the included points one on each line. */
type Form = {
  categoryId: string
  groupId: string
  newGroup: string
  name: string
  description: string
  image: string
  price: string
  originalPrice: string
  durationMinutes: string
  includes: string
  isActive: boolean
  isPopular: boolean
  sortOrder: string
  details: HsDetails
}

const formOf = (s: HsService | undefined, categoryId: string): Form => ({
  categoryId: s?.categoryId ?? categoryId,
  groupId: s?.groupId ?? '',
  newGroup: '',
  name: s?.name ?? '',
  description: s?.description ?? '',
  image: s?.image ?? '',
  price: s ? String(s.pricePaise / 100) : '',
  originalPrice: s?.originalPricePaise ? String(s.originalPricePaise / 100) : '',
  durationMinutes: s?.durationMinutes ? String(s.durationMinutes) : '',
  includes: s?.includes.join('\n') ?? '',
  isActive: s?.isActive ?? true,
  isPopular: s?.isPopular ?? false,
  sortOrder: String(s?.sortOrder ?? 0),
  details: s?.details ?? hsDetailsSchema.parse({}),
})

const bodyOf = ({ price, originalPrice, durationMinutes, includes, sortOrder, groupId, ...form }: Omit<Form, 'newGroup'>) => ({
  ...form,
  groupId: groupId || null,
  pricePaise: Math.round(Number(price) * 100),
  originalPricePaise: Math.round(Number(originalPrice) * 100),
  durationMinutes: Number(durationMinutes),
  includes: includes.split('\n').map((line) => line.trim()).filter(Boolean),
  sortOrder: Number(sortOrder),
})

/** A price of its own, or an option with one. */
const hasPrice = (s: HsService) => s.pricePaise >= 2000 || s.details.options.some((o) => o.isActive && o.pricePaise > 0)
const priceOf = (s: HsService) => {
  if (s.pricePaise) return rupees(s.pricePaise)
  const prices = s.details.options.filter((o) => o.isActive).map((o) => o.pricePaise)
  return prices.length ? `from ${rupees(Math.min(...prices))}` : '—'
}

function Services({ categories, groups, services, reload }: {
  categories: HsCategory[]
  groups: HsGroup[]
  services: HsService[]
  reload: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ id?: string; form: Form }>()
  const [unpriced, setUnpriced] = useState(false)
  const found = services.filter(
    (s) => (!category || s.categoryId === category) && (!unpriced || !hasPrice(s)) && s.name.toLowerCase().includes(query.trim().toLowerCase())
  )
  const { shown, pager } = usePager(found)
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? ''
  const change = (patch: Partial<Form>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: Form, id?: string) =>
    run(async () => {
      const { newGroup, ...rest } = form
      let groupId = rest.groupId
      if (newGroup.trim()) {
        groupId = (await save('/groups', { categoryId: rest.categoryId, name: newGroup.trim() })).id
      }
      await save('/services', bodyOf({ ...rest, groupId }), id)
      await reload()
      setOpen(undefined)
    })

  return (
    <div className="space-y-6">
      <Toolbar note="What customers can add to the cart, with its price.">
        <select aria-label="Category" className={smallControl} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={unpriced} onChange={(e) => setUnpriced(e.target.checked)} /> Needs a price
        </label>
        <SearchBox label="Search services" value={query} onChange={setQuery} />
        {categories.length > 0 && <AddButton label="Add service" onClick={() => setOpen({ form: formOf(undefined, category || categories[0]!.id) })} />}
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['Service', 'Category', 'Heading', 'Price', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!found.length}
        empty={services.length ? 'No service matches.' : 'No services yet'}
        emptyNote={categories.length ? undefined : 'Add a category first.'}
        footer={pager}
      >
        {shown.map((s) => (
          <tr key={s.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3 font-medium text-slate-900">
                <Thumb src={s.image} name={s.name} /> {s.name}
                {s.isPopular && <Pill tone="violet">Popular</Pill>}
              </div>
            </Cell>
            <Cell>{nameOf(s.categoryId)}</Cell>
            <Cell>{groups.find((g) => g.id === s.groupId)?.name ?? '—'}</Cell>
            <Cell>
              {priceOf(s)}
              {s.details.options.length > 0 && <p className="text-xs text-slate-500">{s.details.options.length} options</p>}
            </Cell>
            <Cell>
              <Switch on={s.isActive} label={`${s.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...formOf(s, s.categoryId), isActive }, s.id)} />
            </Cell>
            <Cell>
              <div className="flex justify-end">
                <IconButton icon={Pencil} label={`Edit ${s.name}`} onClick={() => setOpen({ id: s.id, form: formOf(s, s.categoryId) })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit service' : 'Add service'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy} wide>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              <select className={box} value={open.form.categoryId} onChange={(e) => change({ categoryId: e.target.value, groupId: '' })}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Heading in the category">
              <select className={box} value={open.form.groupId} onChange={(e) => change({ groupId: e.target.value })}>
                <option value="">None</option>
                {groups.filter((g) => g.categoryId === open.form.categoryId).map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Or a new heading">
              <input className={box} maxLength={80} value={open.form.newGroup} onChange={(e) => change({ newGroup: e.target.value })} />
            </Field>
            <Field label="Name">
              <input className={box} required maxLength={80} value={open.form.name} onChange={(e) => change({ name: e.target.value })} />
            </Field>
            <Field label="Price (₹)" note="0 when the customer pays only for the options below.">
              <input className={box} required type="number" min={0} step="0.01" value={open.form.price} onChange={(e) => change({ price: e.target.value })} />
            </Field>
            <Field label="Crossed-out price (₹)" note="Leave empty for none.">
              <input className={box} type="number" min={0} step="0.01" value={open.form.originalPrice} onChange={(e) => change({ originalPrice: e.target.value })} />
            </Field>
            <Field label="Takes (minutes)">
              <input className={box} type="number" min={0} value={open.form.durationMinutes} onChange={(e) => change({ durationMinutes: e.target.value })} />
            </Field>
            <Field label="Order" note="A smaller number comes first.">
              <input className={box} type="number" min={0} value={open.form.sortOrder} onChange={(e) => change({ sortOrder: e.target.value })} />
            </Field>
          </div>
          <Field label="Description">
            <textarea className={box} rows={3} maxLength={1000} value={open.form.description} onChange={(e) => change({ description: e.target.value })} />
          </Field>
          <Field label="What is included" note="One point on each line.">
            <textarea className={box} rows={3} value={open.form.includes} onChange={(e) => change({ includes: e.target.value })} />
          </Field>
          <Details details={open.form.details} links={{ categories, services }} onChange={(details) => change({ details })} />
          <ImageField label="Picture" folder="home-services/services" value={open.form.image} onChange={(image) => change({ image })} />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={open.form.isPopular} onChange={(e) => change({ isPopular: e.target.checked })} /> Show under "Most booked" on the first page
          </label>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

const kindNames: Record<HsDetails['kind'], string> = {
  standard: 'One visit, fixed price', multi_visit: 'Several visits', minute: 'Priced by time', consultation: 'Consultation: the price comes after the visit',
}

/** What makes a service special: its options with prices, its visits and the sections of its page. */
function Details({ details, links, onChange }: { details: HsDetails; links: { categories: HsCategory[]; services: HsService[] }; onChange: (details: HsDetails) => void }) {
  const change = (patch: Partial<HsDetails>) => onChange({ ...details, ...patch })
  const { options, visits } = details
  const option = (i: number, patch: Partial<HsOption>) => change({ options: options.with(i, { ...options[i]!, ...patch }) })
  const visit = (i: number, patch: Partial<HsDetails['visits'][number]>) => change({ visits: visits.with(i, { ...visits[i]!, ...patch }) })
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Kind">
          <select className={box} value={details.kind} onChange={(e) => change({ kind: e.target.value as HsDetails['kind'] })}>
            {Object.entries(kindNames).map(([value, name]) => (
              <option key={value} value={value}>{name}</option>
            ))}
          </select>
        </Field>
        {details.kind === 'minute' && (
          <Field label="Each 10 minutes more (₹)">
            <input className={box} type="number" min={0} value={details.extraTenMinutesPaise / 100} onChange={(e) => change({ extraTenMinutesPaise: Math.round(Number(e.target.value) * 100) })} />
          </Field>
        )}
        <Field label="Stars at the start" note="Only until a customer rates it.">
          <input className={box} type="number" min={0} max={5} step="0.1" value={details.startRating} onChange={(e) => change({ startRating: Number(e.target.value) })} />
        </Field>
        <Field label="Number of ratings at the start">
          <input className={box} maxLength={20} value={details.startRatingCount} onChange={(e) => change({ startRatingCount: e.target.value })} />
        </Field>
      </div>
      <details className="rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer font-semibold text-slate-900">Options with their own price ({options.length})</summary>
        <div className="mt-4 space-y-3">
          {options.map((o, i) => (
            <div key={o.id} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
              <Field label="Name">
                <input className={box} required maxLength={120} value={o.title} onChange={(e) => option(i, { title: e.target.value })} />
              </Field>
              <Field label="Price (₹)">
                <input className={box} type="number" min={0} step="0.01" value={o.pricePaise / 100} onChange={(e) => option(i, { pricePaise: Math.round(Number(e.target.value) * 100) })} />
              </Field>
              <Field label="Under the heading">
                <input className={box} maxLength={80} value={o.group} onChange={(e) => option(i, { group: e.target.value })} />
              </Field>
              <Field label="Description">
                <input className={box} maxLength={500} value={o.description} onChange={(e) => option(i, { description: e.target.value })} />
              </Field>
              <ImageField label="Picture" folder="home-services/options" value={o.image} onChange={(image) => option(i, { image })} />
              <div className="flex items-end justify-between">
                <Switch on={o.isActive} label={`${o.title} can be chosen`} onChange={(isActive) => option(i, { isActive })} />
                <IconButton icon={Trash2} tone="red" label={`Remove ${o.title}`} onClick={() => change({ options: options.filter((x) => x !== o) })} />
              </div>
            </div>
          ))}
          <AddButton label="Add option" onClick={() => change({ options: [...options, { id: crypto.randomUUID(), title: '', group: '', description: '', image: '', pricePaise: 0, isActive: true }] })} />
        </div>
      </details>
      {details.kind === 'multi_visit' && (
        <details className="rounded-xl border border-slate-200 p-4" open>
          <summary className="cursor-pointer font-semibold text-slate-900">Visits ({visits.length})</summary>
          <div className="mt-4 space-y-3">
            {visits.map((v, i) => (
              <div key={i} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
                <Field label={`Visit ${i + 1}`}>
                  <input className={box} maxLength={120} value={v.title} onChange={(e) => visit(i, { title: e.target.value })} />
                </Field>
                <Field label="Days after the one before">
                  <input className={box} type="number" min={0} value={v.daysAfter} onChange={(e) => visit(i, { daysAfter: Number(e.target.value) })} />
                </Field>
                <Field label="Minutes">
                  <input className={box} type="number" min={0} value={v.minutes} onChange={(e) => visit(i, { minutes: Number(e.target.value) })} />
                </Field>
                <div className="flex items-end justify-end">
                  <IconButton icon={Trash2} tone="red" label={`Remove visit ${i + 1}`} onClick={() => change({ visits: visits.filter((x) => x !== v) })} />
                </div>
              </div>
            ))}
            <AddButton label="Add visit" onClick={() => change({ visits: [...visits, { title: '', daysAfter: 0, minutes: 60 }] })} />
          </div>
        </details>
      )}
      <details className="rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer font-semibold text-slate-900">Sections of its page ({details.blocks.length})</summary>
        <div className="mt-4">
          <Blocks blocks={details.blocks} links={links} onChange={(blocks) => change({ blocks })} />
        </div>
      </details>
    </div>
  )
}

/* ---------- Sub-categories ---------- */

export function GroupsPage() {
  const state = useLoad(fetchCatalogue)
  return <LoadState {...state}>{(data) => <Groups {...data} reload={state.reload} />}</LoadState>
}

function Groups({ categories, groups, services, reload }: {
  categories: HsCategory[]
  groups: HsGroup[]
  services: HsService[]
  reload: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [category, setCategory] = useState('')
  const [open, setOpen] = useState<{ id?: string; form: HsGroupInput }>()
  const found = groups.filter((g) => !category || g.categoryId === category)
  const { shown, pager } = usePager(found)
  const change = (patch: Partial<HsGroupInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: HsGroupInput, id?: string) =>
    run(async () => {
      await save('/groups', form, id)
      await reload()
      setOpen(undefined)
    })
  const empty = { categoryId: category || categories[0]?.id || '', name: '', image: '', isActive: true, sortOrder: 0 }

  return (
    <div className="space-y-6">
      <Toolbar note="The picture tiles at the top of a category page. Each one holds services.">
        <select aria-label="Category" className={smallControl} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {categories.length > 0 && <AddButton label="Add sub-category" onClick={() => setOpen({ form: empty })} />}
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['Sub-category', 'Category', 'Services', 'Order', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!found.length}
        empty="No sub-categories yet"
        footer={pager}
      >
        {shown.map(({ id, ...form }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3 font-medium text-slate-900">
                <Thumb src={form.image} name={form.name} /> {form.name}
              </div>
            </Cell>
            <Cell>{categories.find((c) => c.id === form.categoryId)?.name}</Cell>
            <Cell>{services.filter((s) => s.groupId === id).length}</Cell>
            <Cell>{form.sortOrder}</Cell>
            <Cell>
              <Switch on={form.isActive} label={`${form.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} />
            </Cell>
            <Cell>
              <div className="flex justify-end">
                <IconButton icon={Pencil} label={`Edit ${form.name}`} onClick={() => setOpen({ id, form })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit sub-category' : 'Add sub-category'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <Field label="Category">
            <select className={box} value={open.form.categoryId} onChange={(e) => change({ categoryId: e.target.value })}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Name">
            <input className={box} required maxLength={80} value={open.form.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          <ImageField label="Picture (square)" folder="home-services/groups" value={open.form.image} onChange={(image) => change({ image })} />
          <Field label="Order" note="A smaller number comes first.">
            <input className={box} type="number" min={0} value={open.form.sortOrder} onChange={(e) => change({ sortOrder: Number(e.target.value) })} />
          </Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
