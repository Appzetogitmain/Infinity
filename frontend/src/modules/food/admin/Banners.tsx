import { useState, type FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { adminBannerSchema, bannerLinkTypes, foodCategorySchema, ownedRestaurantSchema, type AdminBannerDto } from '@shared/contracts/food'
import {
  ActionError, box, button, Cell, control, Field, IconButton, ImageField, Panel, Pill, plainButton, SearchBox, Switch, TableCard, Thumb,
  Toolbar, useAction, usePager,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { BannerWords, type Banner } from './BannerWords'
import { api, dateTime, Two } from './parts'
import { stageOf } from './schedule'

const listSchema = z.array(adminBannerSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const categoriesSchema = z.array(foodCategorySchema)
const fetchPage = async () => {
  const [banners, restaurants, categories] = await Promise.all([
    api('/banners', listSchema),
    api('/restaurants?status=approved', restaurantsSchema),
    api('/categories', categoriesSchema),
  ])
  // Only a shared category can be opened by a banner.
  return { banners, restaurants, categories: categories.filter((one) => !one.restaurantId) }
}

type LinkType = Banner['linkType']
const types: Record<LinkType, string> = {
  none: 'Picture only', restaurant: 'Restaurant wise', category: 'Category wise', search: 'Search',
}
const opensLabels: Record<LinkType, string> = {
  none: 'Nothing (picture only)', restaurant: 'A restaurant', category: 'A category', search: 'A search',
}
const empty: Banner = {
  title: '', image: '', badge: '', subtitle: '', ctaText: '', textPosition: 'center-left', accentColor: '',
  linkType: 'none', linkValue: '', isActive: true, sortOrder: 0, startsAt: null, endsAt: null,
}

export function BannersPage() {
  const state = useLoad(fetchPage)
  const saving = useAction()
  const changing = useAction()
  const [form, setForm] = useState<Banner>(empty)
  /** The banner being changed. Without one, the form adds a new banner. */
  const [editing, setEditing] = useState<string>()
  const [query, setQuery] = useState('')
  const [type, setType] = useState<LinkType | 'all'>('all')
  const set = (change: Partial<Banner>) => setForm((now) => ({ ...now, ...change }))
  const reset = () => {
    setEditing(undefined)
    setForm(empty)
  }
  const edit = ({ id, ...banner }: AdminBannerDto) => {
    setEditing(id)
    setForm(banner)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const send = async (body: Banner, id?: string) => {
    await api(`/banners${id ? `/${id}` : ''}`, adminBannerSchema, { method: id ? 'PUT' : 'POST', body })
    await state.reload()
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    const body = form.linkType === 'none' ? { ...form, ctaText: '' } : form
    if (await saving.run(() => send(body, editing))) reset()
  }
  const remove = ({ id, title }: AdminBannerDto) => {
    if (!window.confirm(`Delete the banner "${title || 'without a title'}"? This cannot be undone.`)) return
    void changing.run(async () => {
      await api(`/banners/${id}`, z.null(), { method: 'DELETE' })
      if (editing === id) reset()
      await state.reload()
    })
  }

  return (
    <LoadState {...state}>
      {({ banners, restaurants, categories }) => {
        const targets = form.linkType === 'restaurant' ? restaurants : form.linkType === 'category' ? categories : undefined
        const nameOf = ({ linkType, linkValue }: Banner) =>
          linkType === 'none'
            ? '—'
            : linkType === 'search'
              ? `“${linkValue}”`
              : ((linkType === 'restaurant' ? restaurants : categories).find((one) => one.id === linkValue)?.name ?? 'No longer available')
        const shown = banners.filter(
          (banner) => (type === 'all' || banner.linkType === type) && banner.title.toLowerCase().includes(query.trim().toLowerCase())
        )
        return (
          <div className="space-y-6">
            <Panel
              title={editing ? 'Edit Banner' : 'Add New Banner'}
              note="A picture with words at the top of the Food page in the customer app."
            >
              <form onSubmit={(e) => void submit(e)} className="space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                  <Field label="Banner Title *">
                    <input required maxLength={80} placeholder="New banner" value={form.title} onChange={(e) => set({ title: e.target.value })} className={box} />
                  </Field>
                  <Field label="Tap opens">
                    <select value={form.linkType} onChange={(e) => set({ linkType: e.target.value as LinkType, linkValue: '' })} className={box}>
                      {bannerLinkTypes.map((one) => (
                        <option key={one} value={one}>
                          {opensLabels[one]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {targets && (
                    <Field label={form.linkType === 'restaurant' ? 'Restaurant *' : 'Category *'}>
                      <select required value={form.linkValue} onChange={(e) => set({ linkValue: e.target.value })} className={box}>
                        <option value="">Select</option>
                        {targets.map((target) => (
                          <option key={target.id} value={target.id}>
                            {target.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  {form.linkType === 'search' && (
                    <Field label="Search for *">
                      <input required maxLength={120} placeholder="Biryani" value={form.linkValue} onChange={(e) => set({ linkValue: e.target.value })} className={box} />
                    </Field>
                  )}
                  <Field label="Display Order" note="The lowest number comes first.">
                    <input type="number" required min={0} max={10000} value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={box} />
                  </Field>
                  <Field label="Visibility">
                    <select value={form.isActive ? 'active' : 'inactive'} onChange={(e) => set({ isActive: e.target.value === 'active' })} className={box}>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </Field>
                </div>
                <ImageField wide label="Banner Image *" folder="food/banners" value={form.image} onChange={(image) => set({ image })} />
                <BannerWords banner={form} onChange={set} />
                <ActionError error={saving.error} />
                <div className="flex justify-end gap-3">
                  <button type="button" disabled={saving.busy} onClick={reset} className={plainButton}>
                    {editing ? 'Cancel Edit' : 'Reset'}
                  </button>
                  <button type="submit" disabled={saving.busy || !form.image} title={form.image ? undefined : 'Upload a picture first'} className={button}>
                    {editing ? 'Update Banner' : 'Submit'}
                  </button>
                </div>
              </form>
            </Panel>

            <Toolbar
              note={
                <span className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  Food Banners <Pill>{shown.length}</Pill>
                </span>
              }
            >
              <select aria-label="Banner type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={control}>
                <option value="all">All Banners</option>
                {bannerLinkTypes.map((one) => (
                  <option key={one} value={one}>
                    {types[one]}
                  </option>
                ))}
              </select>
              <SearchBox label="Search by title" value={query} onChange={setQuery} />
            </Toolbar>
            <ActionError error={changing.error} />
            <BannerTable
              banners={shown}
              busy={changing.busy}
              nameOf={nameOf}
              onActive={({ id, ...banner }, isActive) => void changing.run(() => send({ ...banner, isActive }, id))}
              onEdit={edit}
              onRemove={remove}
            />
          </div>
        )
      }}
    </LoadState>
  )
}

function BannerTable({
  banners,
  busy,
  nameOf,
  onActive,
  onEdit,
  onRemove,
}: {
  banners: AdminBannerDto[]
  busy: boolean
  nameOf: (banner: Banner) => string
  onActive: (banner: AdminBannerDto, isActive: boolean) => void
  onEdit: (banner: AdminBannerDto) => void
  onRemove: (banner: AdminBannerDto) => void
}) {
  const { shown, start, pager } = usePager(banners)
  const times = ({ startsAt, endsAt }: Banner) =>
    startsAt || endsAt ? `${startsAt ? dateTime(startsAt) : 'Now'} – ${endsAt ? dateTime(endsAt) : 'no end'}` : 'Always'
  return (
    <TableCard
      columns={['SI', 'Banner Info', 'Banner Type', 'Tap Opens', 'Order', 'Shown', 'Status', { label: 'Action', className: 'text-center' }]}
      isEmpty={!banners.length}
      empty="No banners found"
      emptyNote="Until one is added, the Food page shows no banner."
      footer={pager}
    >
      {shown.map((banner, index) => {
        const name = banner.title || 'Untitled Banner'
        const stage = stageOf(banner)
        return (
          <tr key={banner.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={banner.image} name={name} className="h-12 w-24" />
                <Two top={name} bottom={banner.subtitle} />
              </div>
            </Cell>
            <Cell className="whitespace-nowrap">{types[banner.linkType]}</Cell>
            <Cell>{nameOf(banner)}</Cell>
            <Cell>{banner.sortOrder}</Cell>
            <Cell>{times(banner)}</Cell>
            <Cell>
              <div className="flex items-center gap-2">
                <Switch on={banner.isActive} label={`${name} is active`} disabled={busy} onChange={(isActive) => onActive(banner, isActive)} />
                {(stage.label === 'Expired' || stage.label === 'Scheduled') && <Pill tone={stage.tone}>{stage.label}</Pill>}
              </div>
            </Cell>
            <Cell>
              <div className="flex justify-center gap-1">
                <IconButton icon={Pencil} label={`Edit ${name}`} onClick={() => onEdit(banner)} />
                <IconButton icon={Trash2} tone="red" label={`Delete ${name}`} disabled={busy} onClick={() => onRemove(banner)} />
              </div>
            </Cell>
          </tr>
        )
      })}
    </TableCard>
  )
}
