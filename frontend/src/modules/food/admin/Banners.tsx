import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import {
  adminBannerSchema, bannerLinkTypes, bannerTextPositions, foodCategorySchema, ownedRestaurantSchema, type AdminBannerDto,
} from '@shared/contracts/food'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, DataTable, dateTime, Field, Photo, PhotoInput, smallButton, Two, useAction, words } from './parts'

const listSchema = z.array(adminBannerSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const categoriesSchema = z.array(foodCategorySchema)
const fetchPage = async () => {
  const [banners, restaurants, categories] = await Promise.all([
    api('/banners', listSchema),
    api('/restaurants?status=approved', restaurantsSchema),
    api('/categories', categoriesSchema),
  ])
  return { banners, restaurants, categories }
}

type Banner = Omit<AdminBannerDto, 'id'>
type Named = { id: string; name: string }
const empty: Banner = {
  title: '', image: '', badge: '', subtitle: '', ctaText: '', textPosition: 'center-left', accentColor: '',
  linkType: 'none', linkValue: '', isActive: true, sortOrder: 0, startsAt: null, endsAt: null,
}

/** A date-and-time box works in the time of this computer; the API takes and gives UTC. */
const toBox = (iso: string | null) => {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const fromBox = (value: string) => (value ? new Date(value).toISOString() : null)

const across = { left: 'items-start text-left', center: 'items-center text-center', right: 'items-end text-right' }
const down = { top: 'justify-start', center: 'justify-center', bottom: 'justify-end' }

/** Roughly what the app draws: the picture, darkened, with the words on it. */
function Preview({ banner }: { banner: Banner }) {
  const [vertical, horizontal] = banner.textPosition.split('-') as [keyof typeof down, keyof typeof across]
  const accent = banner.accentColor || '#E23744'
  return (
    <div className="relative aspect-[2/1] w-full max-w-md overflow-hidden rounded-xl bg-neutral-200">
      {banner.image && <img src={photoUrl(banner.image)} alt="" className="absolute inset-0 size-full object-cover" />}
      <div className={`absolute inset-0 flex flex-col gap-1 bg-black/40 p-4 text-white ${down[vertical]} ${across[horizontal]}`}>
        {banner.badge && (
          <span className="rounded px-2 py-0.5 text-[10px] font-bold tracking-wider" style={{ backgroundColor: accent }}>
            {banner.badge}
          </span>
        )}
        {banner.title && <span className="text-lg leading-tight font-bold">{banner.title}</span>}
        {banner.subtitle && <span className="text-xs">{banner.subtitle}</span>}
        {banner.ctaText && (
          <span className="mt-1 rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: accent }}>
            {banner.ctaText}
          </span>
        )}
      </div>
      {!banner.image && <p className="absolute inset-x-0 bottom-2 text-center text-xs text-neutral-600">No picture yet</p>}
    </div>
  )
}

export function BannersPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<Banner>(empty)
  /** The banner being changed. Without one, the form adds a new banner. */
  const [editing, setEditing] = useState<string>()
  const set = (change: Partial<Banner>) => setForm((now) => ({ ...now, ...change }))
  const close = () => {
    setEditing(undefined)
    setForm(empty)
  }

  const save = (body: Banner, id?: string) =>
    run(async () => {
      await api(`/banners${id ? `/${id}` : ''}`, adminBannerSchema, { method: id ? 'PUT' : 'POST', body })
      await state.reload()
    })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await save(form, editing)) close()
  }
  const remove = ({ id, title }: AdminBannerDto) => {
    if (!window.confirm(`Delete the banner "${title || 'without a title'}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/banners/${id}`, z.null(), { method: 'DELETE' })
      if (editing === id) close()
      await state.reload()
    })
  }

  return (
    <LoadState {...state}>
      {({ banners, restaurants, categories }) => {
        const targets: Record<string, Named[]> = { restaurant: restaurants, category: categories }
        const opens = ({ linkType, linkValue }: Banner) =>
          linkType === 'none'
            ? 'Nothing'
            : `${words(linkType)}: ${targets[linkType]?.find((target) => target.id === linkValue)?.name ?? linkValue}`
        const shown = ({ startsAt, endsAt }: Banner) =>
          startsAt || endsAt ? `${startsAt ? dateTime(startsAt) : 'Now'} – ${endsAt ? dateTime(endsAt) : 'no end'}` : 'Always'
        return (
          <>
            <Section
              title={editing ? 'Change the banner' : 'Add a banner'}
              note="A picture with words on the first page of Food in the customer app"
            >
              <form onSubmit={(e) => void submit(e)} className="grid gap-6 lg:grid-cols-[1fr_auto]">
                <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <PhotoInput label="Picture" folder="food/banners" value={form.image} onChange={(image) => set({ image })} />
                  <Field label="Title">
                    <input maxLength={80} value={form.title} onChange={(e) => set({ title: e.target.value })} className={control} />
                  </Field>
                  <Field label="Second line">
                    <input maxLength={120} value={form.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className={control} />
                  </Field>
                  <Field label="Badge" note="Small words above the title, such as BIRYANI FEST">
                    <input maxLength={24} value={form.badge} onChange={(e) => set({ badge: e.target.value })} className={control} />
                  </Field>
                  <Field label="Button words" note="Empty: no button">
                    <input maxLength={20} placeholder="Order now" value={form.ctaText} onChange={(e) => set({ ctaText: e.target.value })} className={control} />
                  </Field>
                  <Field label="Where the words stand">
                    <select value={form.textPosition} onChange={(e) => set({ textPosition: e.target.value as Banner['textPosition'] })} className={control}>
                      {bannerTextPositions.map((position) => (
                        <option key={position} value={position}>
                          {words(position.replace('-', ', '))}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Colour of the badge and button" note="Empty: the app's own colour">
                    <input
                      pattern="#[0-9a-fA-F]{6}"
                      placeholder="#E23744"
                      value={form.accentColor}
                      onChange={(e) => set({ accentColor: e.target.value.trim() })}
                      className={control}
                    />
                  </Field>
                  <Field label="A tap opens">
                    <select
                      value={form.linkType}
                      onChange={(e) => set({ linkType: e.target.value as Banner['linkType'], linkValue: '' })}
                      className={control}
                    >
                      {bannerLinkTypes.map((type) => (
                        <option key={type} value={type}>
                          {type === 'none' ? 'Nothing' : type === 'search' ? 'A search' : `A ${type}`}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {form.linkType === 'search' && (
                    <Field label="Search for">
                      <input required maxLength={120} placeholder="Biryani" value={form.linkValue} onChange={(e) => set({ linkValue: e.target.value })} className={control} />
                    </Field>
                  )}
                  {(form.linkType === 'restaurant' || form.linkType === 'category') && (
                    <Field label={words(form.linkType)}>
                      <select required value={form.linkValue} onChange={(e) => set({ linkValue: e.target.value })} className={control}>
                        <option value="">Choose…</option>
                        {targets[form.linkType]?.map((target) => (
                          <option key={target.id} value={target.id}>
                            {target.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field label="Order" note="The lowest number comes first">
                    <input type="number" min={0} max={10000} required value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={control} />
                  </Field>
                  <Field label="Show from" note="Empty: from now">
                    <input type="datetime-local" value={toBox(form.startsAt)} onChange={(e) => set({ startsAt: fromBox(e.target.value) })} className={control} />
                  </Field>
                  <Field label="Show until" note="Empty: no end">
                    <input type="datetime-local" value={toBox(form.endsAt)} onChange={(e) => set({ endsAt: fromBox(e.target.value) })} className={control} />
                  </Field>
                  <label className="flex h-10 items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Active
                  </label>
                </div>
                <div className="w-80 max-w-full space-y-3">
                  <Preview banner={form} />
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy || !form.image} className={button}>
                      {editing ? 'Save' : 'Add'}
                    </button>
                    {editing && (
                      <button type="button" className={smallButton} onClick={close}>
                        Cancel
                      </button>
                    )}
                  </div>
                  {!form.image && <p className="text-xs text-neutral-500">Choose a picture first.</p>}
                </div>
              </form>
              <ActionError error={error} />
            </Section>
            <DataTable
              columns={['Photo', 'Title', 'Badge', 'A tap opens', 'Shown', 'Order', 'Active', 'Actions']}
              rows={banners.map(({ id, ...banner }) => ({
                key: id,
                search: `${banner.title} ${banner.badge} ${banner.subtitle}`,
                cells: [
                  <Photo src={banner.image} wide />,
                  <Two top={banner.title || '—'} bottom={banner.subtitle} />,
                  banner.badge || '—',
                  opens(banner),
                  shown(banner),
                  banner.sortOrder,
                  <Switch
                    label={`${banner.title || 'Banner'} is active`}
                    checked={banner.isActive}
                    disabled={busy}
                    onChange={(isActive) => void save({ ...banner, isActive }, id)}
                  />,
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={smallButton}
                      onClick={() => {
                        setEditing(id)
                        setForm(banner)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" disabled={busy} className={smallButton} onClick={() => remove({ id, ...banner })}>
                      Delete
                    </button>
                  </div>,
                ],
              }))}
            />
          </>
        )
      }}
    </LoadState>
  )
}
