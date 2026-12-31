import { useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import {
  healthcareBannerLinks, healthcareBannersSchema, healthcareHomeSchema, ownedDoctorSchema, ownedOfferSchema, ownedPlaceSchema,
  type HealthcareBanner, type HealthcareBannerLink,
} from '@shared/contracts/healthcare'
import { ActionError, box, button, Cell, Field, IconButton, ImageField, Panel, plainButton, smallButton, Switch, TableCard, Thumb, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

type Named = { id: string; name: string }
const fetchPage = async () => {
  const [banners, home, doctors, offers, places] = await Promise.all([
    api('/banners', healthcareBannersSchema),
    api('/home', healthcareHomeSchema),
    api('/doctors?status=approved', z.array(ownedDoctorSchema)),
    api('/offers?status=approved', z.array(ownedOfferSchema)),
    api('/places?status=approved', z.array(ownedPlaceSchema)),
  ])
  const at = ({ id, name, placeName }: Named & { placeName: string }) => ({ id, name: `${name} (${placeName})` })
  const choices: Record<HealthcareBannerLink, Named[]> = { none: [], service: home.services, specialty: home.specialties, doctor: doctors.map(at), offer: offers.map(at), place: places }
  return { banners, choices, top: home.banner }
}
const links: Record<HealthcareBannerLink, string> = {
  none: 'Nothing (picture only)', service: 'A service', specialty: 'Doctors of a specialty', doctor: 'A doctor', offer: 'Home care or a check-up', place: 'A clinic or hospital',
}
type Form = Omit<HealthcareBanner, 'id'>
const empty: Form = { image: '', badge: '', title: '', subtitle: '', buttonText: '', linkType: 'none', linkValue: '', isActive: true }
const MAX = 10
const textFields = [
  ['badge', 'Small label', 'Preventive care', 30],
  ['title', 'Title', 'Full body check-up', 40],
  ['subtitle', 'Line under it', 'Book a time that suits you', 60],
  ['buttonText', 'Button', 'Book now', 20],
] as const

/** The sliding pictures on the first page of Healthcare in the Customer app. One of them can also be the wide banner at the top. */
export function BannersPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<Form>(empty)
  /** The banner being changed. Without one, the form adds a new one. */
  const [editing, setEditing] = useState<string>()
  const set = (change: Partial<Form>) => setForm((now) => ({ ...now, ...change }))
  const reset = () => {
    setEditing(undefined)
    setForm(empty)
  }
  /** The whole list is saved at once: its order is the order in the app. */
  const save = (banners: HealthcareBanner[]) =>
    run(async () => {
      await api('/banners', healthcareBannersSchema, { method: 'PUT', body: banners })
      await state.reload()
    })

  /** Read again first, so nothing that was changed under App Home Page is lost. The words of the page would cover those of the picture. */
  const putOnTop = (banner: string) =>
    run(async () => {
      const home = await api('/home', healthcareHomeSchema)
      await api('/home', healthcareHomeSchema, { method: 'PUT', body: { ...home, banner, bannerHasWords: false } })
      await state.reload()
    })

  return (
    <LoadState {...state}>
      {({ banners, choices, top }) => {
        const submit = async (event: FormEvent) => {
          event.preventDefault()
          const next = editing ? banners.map((one) => (one.id === editing ? { ...form, id: editing } : one)) : [...banners, { ...form, id: crypto.randomUUID() }]
          if (await save(next)) reset()
        }
        const move = (from: number, to: number) => {
          const next = [...banners]
          next.splice(to, 0, ...next.splice(from, 1))
          void save(next)
        }
        const isFull = !editing && banners.length >= MAX
        const opens = ({ linkType, linkValue }: HealthcareBanner) => (linkType === 'none' ? '—' : (choices[linkType].find(({ id }) => id === linkValue)?.name ?? 'No longer available'))
        return (
          <div className="space-y-6">
            <Panel title={editing ? 'Edit Banner' : 'Add New Banner'} note="Shown on the first page of Healthcare in the customer app. Several banners slide, in the middle of the page. For the big one at the very top, press Put at the top in the list below.">
              <form onSubmit={(event) => void submit(event)} className="space-y-6">
                <ImageField wide label="Banner Image *" folder="healthcare/banners" value={form.image} onChange={(image) => set({ image })} note="JPG, PNG or WebP, up to 5 MB. Best 1200 × 550, with the subject on the right." />
                <p className="text-sm text-slate-500">If your picture already has words on it, leave these four empty. Write only what is true for every patient, and never promise a cure. A banner does not change any price.</p>
                <div className="grid gap-6 md:grid-cols-2">
                  {textFields.map(([name, label, example, maxLength]) => (
                    <Field key={name} label={label}>
                      <input maxLength={maxLength} placeholder={example} value={form[name]} onChange={(e) => set({ [name]: e.target.value })} className={box} />
                    </Field>
                  ))}
                  <Field label="Tap opens">
                    <select value={form.linkType} onChange={(e) => set({ linkType: e.target.value as HealthcareBannerLink, linkValue: '' })} className={box}>
                      {healthcareBannerLinks.map((one) => <option key={one} value={one}>{links[one]}</option>)}
                    </select>
                  </Field>
                  {form.linkType !== 'none' && (
                    <Field label={`${links[form.linkType]} *`}>
                      <select required value={form.linkValue} onChange={(e) => set({ linkValue: e.target.value })} className={box}>
                        <option value="">Select</option>
                        {choices[form.linkType].map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                      </select>
                    </Field>
                  )}
                </div>
                <ActionError error={error} />
                <div className="flex justify-end gap-3">
                  <button type="button" disabled={busy} onClick={reset} className={plainButton}>{editing ? 'Cancel Edit' : 'Reset'}</button>
                  <button type="submit" disabled={busy || !form.image || isFull} title={isFull ? `At most ${MAX} banners` : form.image ? undefined : 'Upload a picture first'} className={button}>
                    {editing ? 'Update Banner' : 'Add Banner'}
                  </button>
                </div>
              </form>
            </Panel>
            <TableCard columns={['Banner', 'Tap Opens', 'In the slider', 'Top of the page', 'Order', 'Action']} isEmpty={!banners.length} empty="No banners yet" emptyNote="Until one is added, the app shows no banner.">
              {banners.map((banner, i) => {
                const name = banner.title || `Banner ${i + 1}`
                return (
                  <tr key={banner.id}>
                    <Cell>
                      <div className="flex items-center gap-3">
                        <Thumb src={banner.image} name={name} className="h-12 w-28" />
                        <div><p className="font-semibold text-slate-900">{name}</p><p className="text-xs text-slate-500">{banner.subtitle}</p></div>
                      </div>
                    </Cell>
                    <Cell>{opens(banner)}</Cell>
                    <Cell><Switch on={banner.isActive} label={`${name} is shown`} disabled={busy} onChange={(isActive) => void save(banners.map((one) => (one.id === banner.id ? { ...one, isActive } : one)))} /></Cell>
                    <Cell>
                      <button type="button" disabled={busy} className={smallButton} onClick={() => void putOnTop(top === banner.image ? '' : banner.image)}>
                        {top === banner.image ? 'Take away from the top' : 'Put at the top'}
                      </button>
                    </Cell>
                    <Cell>
                      <div className="flex gap-1">
                        <IconButton icon={ArrowUp} label={`Move ${name} up`} disabled={busy || i === 0} onClick={() => move(i, i - 1)} />
                        <IconButton icon={ArrowDown} label={`Move ${name} down`} disabled={busy || i === banners.length - 1} onClick={() => move(i, i + 1)} />
                      </div>
                    </Cell>
                    <Cell>
                      <div className="flex gap-1">
                        <IconButton
                          icon={Pencil}
                          label={`Edit ${name}`}
                          onClick={() => {
                            const { id, ...rest } = banner
                            setEditing(id)
                            setForm(rest)
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                        />
                        <IconButton
                          icon={Trash2}
                          tone="red"
                          label={`Delete ${name}`}
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
                            if (editing === banner.id) reset()
                            void save(banners.filter(({ id }) => id !== banner.id))
                          }}
                        />
                      </div>
                    </Cell>
                  </tr>
                )
              })}
            </TableCard>
          </div>
        )
      }}
    </LoadState>
  )
}
