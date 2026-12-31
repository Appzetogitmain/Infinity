import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import {
  hsAdminBookingsSchema,
  hsBannersSchema,
  hsCategoriesSchema,
  hsContentSchema,
  hsCouponsSchema,
  hsProfessionalsSchema,
  hsSettingsSchema,
  hsZonesSchema,
  type HsBanner,
  type HsBannerInput,
  type HsCategory,
  type HsCoupon,
  type HsCouponInput,
  type HsProfessional,
  type HsProfessionalInput,
  type HsSettings,
  type HsZone,
} from '@shared/contracts/home-services'
import {
  ActionError, AddButton, box, button, Cell, Field, IconButton, ImageField, Panel, Pill, smallButton, Switch, TableCard, Toolbar, useAction, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, save, when } from './api'

/* ---------- Banners ---------- */

const fetchBanners = async () => {
  const [banners, categories, home] = await Promise.all([api('/banners', hsBannersSchema), api('/categories', hsCategoriesSchema), api('/content/home', hsContentSchema)])
  return { banners, categories, second: secondSchema.parse(home.ctaBanner ?? {}) }
}

/** The one banner further down the first page. The app writes its title and button over the picture. */
const secondSchema = z.object({
  title: z.string().catch(''),
  buttonText: z.string().catch(''),
  imageUrl: z.string().catch(''),
  targetCategoryId: z.string().nullable().catch(null),
})
type Second = z.infer<typeof secondSchema>

export function BannersPage() {
  const state = useLoad(fetchBanners)
  return <LoadState {...state}>{(data) => <Banners {...data} reload={state.reload} />}</LoadState>
}

const emptyBanner: HsBannerInput = { title: '', image: '', categoryId: null, isActive: true, sortOrder: 0 }

function Banners({ banners, categories, second, reload }: { banners: HsBanner[]; categories: HsCategory[]; second: Second; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: HsBannerInput }>()
  const change = (patch: Partial<HsBannerInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: HsBannerInput, id?: string) =>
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
  const move = (from: number, to: number) => {
    const order = [...banners]
    order.splice(to, 0, ...order.splice(from, 1))
    void run(async () => {
      for (const [i, { id, ...form }] of order.entries()) if (form.sortOrder !== i) await save('/banners', { ...form, sortOrder: i }, id)
      await reload()
    })
  }

  return (
    <div className="space-y-6">
      <Toolbar note="The pictures that slide at the top of the first page. Use a wide picture, 2.5 to 1.">
        <AddButton label="Add banner" onClick={() => setOpen({ form: { ...emptyBanner, sortOrder: banners.length } })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['Order', 'Picture', 'Title', 'Opens', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!banners.length}
        empty="No banners yet"
      >
        {banners.map(({ id, ...form }, i) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex">
                <IconButton icon={ArrowUp} tone="grey" label={`Move banner ${i + 1} up`} disabled={busy || i === 0} onClick={() => move(i, i - 1)} />
                <IconButton icon={ArrowDown} tone="grey" label={`Move banner ${i + 1} down`} disabled={busy || i === banners.length - 1} onClick={() => move(i, i + 1)} />
              </div>
            </Cell>
            <Cell>
              <img src={photoUrl(form.image)} alt="" className="h-14 w-36 rounded-xl object-cover" />
            </Cell>
            <Cell>{form.title || '—'}</Cell>
            <Cell>{categories.find((c) => c.id === form.categoryId)?.name ?? 'Nothing'}</Cell>
            <Cell>
              <Switch on={form.isActive} label="Banner is active" disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} />
            </Cell>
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
          <ImageField label="Picture" folder="home-services/banners" value={open.form.image} onChange={(image) => change({ image })} wide />
          <Field label="Title">
            <input className={box} maxLength={80} value={open.form.title} onChange={(e) => change({ title: e.target.value })} />
          </Field>
          <Field label="A tap opens">
            <select className={box} value={open.form.categoryId ?? ''} onChange={(e) => change({ categoryId: e.target.value || null })}>
              <option value="">Nothing</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <ActionError error={error} />
        </Window>
      )}
      <SecondBanner first={second} categories={categories} />
    </div>
  )
}

function SecondBanner({ first, categories }: { first: Second; categories: HsCategory[] }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(first)
  const [saved, setSaved] = useState(false)
  const change = (patch: Partial<Second>) => {
    setSaved(false)
    setForm((now) => ({ ...now, ...patch }))
  }
  const store = (form: Second) =>
    run(async () => {
      // Read again, so nothing that was saved meanwhile under Home Page is lost.
      const home = await api('/content/home', hsContentSchema)
      const old = z.record(z.string(), z.unknown()).catch({}).parse(home.ctaBanner)
      await api('/content/home', hsContentSchema, { method: 'PUT', body: { ...home, ctaBanner: { ...old, ...form, slug: '', targetServiceId: null } } })
    }).then(setSaved)
  const remove = () => {
    if (!window.confirm('Remove this banner from the first page? This cannot be undone.')) return
    const none: Second = { title: '', buttonText: '', imageUrl: '', targetCategoryId: null }
    setForm(none)
    void store(none)
  }
  return (
    <Panel title="Banner further down the first page" note="The app writes the title and the button over the left side of the picture, so use a picture without words. Without a title it is not shown.">
      <form
        className="grid max-w-2xl gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void store(form)
        }}
      >
        <ImageField label="Picture" folder="home-services/banners" value={form.imageUrl} onChange={(imageUrl) => change({ imageUrl })} wide />
        <Field label="Title">
          <input className={box} maxLength={80} value={form.title} onChange={(e) => change({ title: e.target.value })} />
        </Field>
        <Field label="Words on the button">
          <input className={box} maxLength={30} value={form.buttonText} onChange={(e) => change({ buttonText: e.target.value })} />
        </Field>
        <Field label="A tap opens">
          <select className={box} value={form.targetCategoryId ?? ''} onChange={(e) => change({ targetCategoryId: e.target.value || null })}>
            <option value="">Nothing</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <ActionError error={error} />
        <div className="flex items-center gap-4">
          <button type="submit" disabled={busy} className={button}>Save banner</button>
          {(form.title || form.imageUrl) && (
            <button type="button" disabled={busy} className={smallButton} onClick={remove}><Trash2 className="inline size-3.5" /> Remove banner</button>
          )}
          {saved && <p role="status" className="text-sm text-emerald-700">Saved. Customers see it within a minute.</p>}
        </div>
      </form>
    </Panel>
  )
}

/* ---------- Professionals ---------- */

const fetchProfessionals = async () => {
  const [professionals, categories, zones] = await Promise.all([api('/professionals', hsProfessionalsSchema), api('/categories', hsCategoriesSchema), api('/zones', hsZonesSchema)])
  return { professionals, categories, zones }
}

export function ProfessionalsPage() {
  const state = useLoad(fetchProfessionals)
  return <LoadState {...state}>{(data) => <Professionals {...data} reload={state.reload} />}</LoadState>
}

const emptyProfessional: HsProfessionalInput = { name: '', phone: '', categoryIds: [], isActive: true, level: 3, zoneIds: [] }

function Professionals({ professionals, categories, zones, reload }: {
  professionals: HsProfessional[]
  zones: HsZone[]
  categories: HsCategory[]
  reload: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: HsProfessionalInput }>()
  const { shown, pager } = usePager(professionals)
  const change = (patch: Partial<HsProfessionalInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: HsProfessionalInput, id?: string) =>
    run(async () => {
      await save('/professionals', form, id)
      await reload()
      setOpen(undefined)
    })

  return (
    <div className="space-y-6">
      <Toolbar note="The people who do the visits. Those who are online in the Vendor app are offered new bookings; you can also give a booking to anyone here.">
        <AddButton label="Add professional" onClick={() => setOpen({ form: emptyProfessional })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['Name', 'Phone', 'Works on', 'Vendor app', 'Open jobs', 'Active', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!professionals.length}
        empty="No professionals yet"
        footer={pager}
      >
        {shown.map(({ id, openJobs, hasApp, isOnline, city, name, phone, categoryIds, isActive, level, zoneIds }) => {
          const form = { name, phone, categoryIds, isActive, level, zoneIds }
          return (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell className="font-medium text-slate-900">{form.name}</Cell>
            <Cell>{form.phone}</Cell>
            <Cell>{form.categoryIds.map((c) => categories.find((x) => x.id === c)?.name).filter(Boolean).join(', ') || 'Everything'}</Cell>
            <Cell>
              <Pill tone={isOnline ? 'green' : 'grey'}>{hasApp ? (isOnline ? 'Online' : 'Offline') : 'Not used'}</Pill>
              {city && <p className="mt-1 text-xs text-slate-500">{city}</p>}
            </Cell>
            <Cell>{openJobs}</Cell>
            <Cell>
              <Switch on={form.isActive} label={`${form.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} />
            </Cell>
            <Cell>
              <div className="flex justify-end">
                <IconButton icon={Pencil} label={`Edit ${form.name}`} onClick={() => setOpen({ id, form })} />
              </div>
            </Cell>
          </tr>
          )
        })}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit professional' : 'Add professional'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <Field label="Name">
            <input className={box} required maxLength={80} value={open.form.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          <Field label="Phone number">
            <input className={box} required inputMode="numeric" maxLength={10} value={open.form.phone} onChange={(e) => change({ phone: e.target.value.replace(/\D/g, '') })} />
          </Field>
          <fieldset>
            <legend className="mb-2 font-medium text-slate-700">Works on</legend>
            <div className="grid grid-cols-2 gap-2">
              {categories.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={open.form.categoryIds.includes(c.id)}
                    onChange={(e) =>
                      change({ categoryIds: e.target.checked ? [...open.form.categoryIds, c.id] : open.form.categoryIds.filter((x) => x !== c.id) })
                    }
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </fieldset>
          {zones.length > 0 && (
            <fieldset>
              <legend className="mb-2 font-medium text-slate-700">Zones (none marked means all)</legend>
              <div className="grid grid-cols-2 gap-2">
                {zones.map((zone) => (
                  <label key={zone.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={open.form.zoneIds.includes(zone.id)}
                      onChange={(e) => change({ zoneIds: e.target.checked ? [...open.form.zoneIds, zone.id] : open.form.zoneIds.filter((x) => x !== zone.id) })}
                    />
                    {zone.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/* ---------- Coupons ---------- */

const fetchCoupons = () => api('/coupons', hsCouponsSchema)

export function CouponsPage() {
  const state = useLoad(fetchCoupons)
  return <LoadState {...state}>{(coupons) => <Coupons coupons={coupons} reload={state.reload} />}</LoadState>
}

const emptyCoupon: HsCouponInput = { code: '', title: '', percent: 10, flatPaise: 0, maxDiscountPaise: 0, minItemsPaise: 0, perCustomer: 1, isActive: true, expiresAt: null }

function Coupons({ coupons, reload }: { coupons: HsCoupon[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: HsCouponInput }>()
  const change = (patch: Partial<HsCouponInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: HsCouponInput, id?: string) =>
    run(async () => {
      await save('/coupons', form, id)
      await reload()
      setOpen(undefined)
    })
  const number = (label: string, key: 'percent' | 'flatPaise' | 'maxDiscountPaise' | 'minItemsPaise' | 'perCustomer', scale = 1, note?: string) =>
    open && (
      <Field label={label} note={note}>
        <input className={box} type="number" min={0} value={open.form[key] / scale} onChange={(e) => change({ [key]: Math.round(Number(e.target.value) * scale) })} />
      </Field>
    )

  return (
    <div className="space-y-6">
      <Toolbar note="Codes a customer types in the cart. The discount comes off the services, not the visit fee.">
        <AddButton label="Add coupon" onClick={() => setOpen({ form: emptyCoupon })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Code', 'Gives', 'Needs', 'Until', 'Active', { label: 'Actions', className: 'text-right' }]} isEmpty={!coupons.length} empty="No coupons yet">
        {coupons.map(({ id, ...form }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell className="font-semibold text-slate-900">{form.code}</Cell>
            <Cell>{form.percent ? `${form.percent}% off${form.maxDiscountPaise ? `, up to ${rupees(form.maxDiscountPaise)}` : ''}` : `${rupees(form.flatPaise)} off`}</Cell>
            <Cell>{form.minItemsPaise ? rupees(form.minItemsPaise) : '—'}</Cell>
            <Cell>{form.expiresAt ? when(form.expiresAt) : '—'}</Cell>
            <Cell>
              <Switch on={form.isActive} label={`${form.code} is active`} disabled={busy} onChange={(isActive) => void store({ ...form, isActive }, id)} />
            </Cell>
            <Cell>
              <div className="flex justify-end">
                <IconButton icon={Pencil} label={`Edit ${form.code}`} onClick={() => setOpen({ id, form })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.id ? 'Edit coupon' : 'Add coupon'} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.form, open.id)} isBlocked={busy}>
          <Field label="Code">
            <input className={box} required maxLength={20} value={open.form.code} onChange={(e) => change({ code: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="What the customer reads">
            <input className={box} maxLength={120} value={open.form.title} onChange={(e) => change({ title: e.target.value })} />
          </Field>
          {number('Percent off', 'percent', 1, 'Or 0, and give an amount.')}
          {number('Amount off (₹)', 'flatPaise', 100)}
          {number('Most it can take off (₹)', 'maxDiscountPaise', 100, '0 means no limit.')}
          {number('Services of at least (₹)', 'minItemsPaise', 100)}
          {number('Uses for each customer', 'perCustomer', 1, '0 means any number of times.')}
          <Field label="Valid until" note="Leave empty for no end.">
            <input
              className={box}
              type="date"
              value={open.form.expiresAt?.slice(0, 10) ?? ''}
              onChange={(e) => change({ expiresAt: e.target.value ? `${e.target.value}T18:29:00.000Z` : null })}
            />
          </Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/* ---------- Ratings ---------- */

const fetchReviews = () => api('/reviews', hsAdminBookingsSchema)

export function ReviewsPage() {
  const state = useLoad(fetchReviews)
  return (
    <LoadState {...state}>
      {(rows) => (
        <TableCard columns={['Visit', 'Customer', 'Services', 'Professional', 'Rating', 'Review']} isEmpty={!rows.length} empty="No ratings yet">
          {rows.map((b) => (
            <tr key={b.id}>
              <Cell className="whitespace-nowrap">{when(b.scheduledAt)}</Cell>
              <Cell>{b.contactName}</Cell>
              <Cell>{b.bill.items.map((i) => i.name).join(', ')}</Cell>
              <Cell>{b.professional?.name ?? '—'}</Cell>
              <Cell className="whitespace-nowrap text-amber-500">{'★'.repeat(b.rating ?? 0)}</Cell>
              <Cell>{b.review || '—'}</Cell>
            </tr>
          ))}
        </TableCard>
      )}
    </LoadState>
  )
}

/* ---------- Settings ---------- */

const fetchSettings = () => api('/settings', hsSettingsSchema)

export function SettingsPage() {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Settings settings={settings} reload={state.reload} />}</LoadState>
}

function Settings({ settings, reload }: { settings: HsSettings; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(settings)
  const [saved, setSaved] = useState(false)
  const [cities, setCities] = useState(settings.serviceCities.join(', '))
  const change = (patch: Partial<HsSettings>) => {
    setSaved(false)
    setForm({ ...form, ...patch })
  }
  const number = (label: string, key: keyof HsSettings, note?: string, scale = 1) => (
    <Field label={label} note={note}>
      <input className={box} type="number" min={0} value={Number(form[key]) / scale} onChange={(e) => change({ [key]: Math.round(Number(e.target.value) * scale) })} />
    </Field>
  )
  const submit = () =>
    run(async () => {
      await api('/settings', hsSettingsSchema, { method: 'PUT', body: form })
      await reload()
      setSaved(true)
    })

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Panel title="Visit times" note="The times a customer can choose, on the clock of India.">
        <div className="grid gap-4 sm:grid-cols-3">
          {number('Open from (hour)', 'openHour')}
          {number('Close at (hour)', 'closeHour')}
          {number('Time between visits (minutes)', 'slotMinutes')}
          {number('Days ahead', 'daysAhead')}
          {number('Notice needed (minutes)', 'leadMinutes')}
        </div>
      </Panel>
      <Panel title="Fees and payment">
        <div className="grid gap-4 sm:grid-cols-2">
          {number('Visit fee (₹)', 'visitFeePaise', undefined, 100)}
          {number('No visit fee from (₹)', 'freeVisitFromPaise', '0 means the fee is always charged.', 100)}
        </div>
        <div className="mt-4 flex gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.cashEnabled} onChange={(e) => change({ cashEnabled: e.target.checked })} /> Cash after the work
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.onlineEnabled} onChange={(e) => change({ onlineEnabled: e.target.checked })} /> Online payment
          </label>
        </div>
      </Panel>
      <Panel title="Instant booking" note="A visit as soon as possible, for a fee.">
        <label className="mb-4 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.instantEnabled} onChange={(e) => change({ instantEnabled: e.target.checked })} /> Customers can book it
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {number('Fee (₹)', 'instantFeePaise', undefined, 100)}
          {number('Arrives within (hours)', 'instantHours')}
        </div>
      </Panel>
      <Panel title="Balance and commission">
        <div className="grid gap-4 sm:grid-cols-2">
          {number('Most a customer can pay from the balance (%)', 'maxWalletPercent')}
          {number('Our commission on each finished job (%)', 'commissionPercent', 'The rest goes to the balance of the professional who uses the Vendor app.')}
        </div>
      </Panel>
      <Panel title="Help" note="Shown on the help pages of the customer app. Empty shows none.">
        <div className="grid gap-4 sm:grid-cols-3">
          {(['supportPhone', 'supportWhatsapp', 'supportEmail'] as const).map((key) => (
            <Field key={key} label={{ supportEmail: 'Email', supportPhone: 'Phone', supportWhatsapp: 'WhatsApp' }[key]}>
              <input className={box} maxLength={key === 'supportEmail' ? 100 : 20} value={form[key]} onChange={(e) => change({ [key]: e.target.value })} />
            </Field>
          ))}
        </div>
      </Panel>
      <Panel title="Area" note="Cities where a visit can be booked. Leave empty to serve everywhere. Once a zone is active on the map, only the zones count.">
        <Field label="Cities" note="Separate them with commas.">
          <input
            className={box}
            value={cities}
            onChange={(e) => {
              setCities(e.target.value)
              change({ serviceCities: e.target.value.split(',').map((c) => c.trim()).filter((c) => c.length > 1) })
            }}
          />
        </Field>
      </Panel>
      <Panel title="Rewards and referral" note="Money goes to the customer's Infinity balance, which can pay for any Infinity order. 0 is off.">
        <div className="grid gap-4 sm:grid-cols-3">
          {number('Back after a booking (%)', 'rewardPercent', 'At most 20.')}
          {number('For the one who shares (₹)', 'referrerBonusPaise', undefined, 100)}
          {number('For the friend (₹)', 'friendBonusPaise', undefined, 100)}
        </div>
      </Panel>
      <ActionError error={error} />
      <div className="flex items-center gap-4">
        <button type="submit" disabled={busy} className={button}>
          Save settings
        </button>
        {saved && <p role="status" className="text-sm text-emerald-700">Saved.</p>}
      </div>
    </form>
  )
}
