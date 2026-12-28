import { useState } from 'react'
import { facilities, venueInputSchema, venueTypeNames, venueTypes, type VenueInput } from '@shared/contracts/fitness'
import { ownedVenueSchema, type OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { ActionError, box, button, Field, ImageField, Panel, plainButton, useAction } from '../../../admin/look'
import { inForm } from '../../../admin/kit'
import { vendorApi, vendorUpload } from '../../../vendor/session'
import { paise } from './model'
import { problemsOf } from './parts'

const fields = [
  ['name', 'Name of the gym or studio'], ['ownerName', 'Owner name'], ['phone', 'Phone for customers'], ['addressLine', 'Building and street'],
  ['area', 'Area (optional)'], ['city', 'City'], ['state', 'State'], ['pincode', 'Pincode'],
] as const

/** The form for a new gym or studio, and for changing one. A new one is hidden until an admin approves it. */
export function DetailsPage({ venue, account, onSaved }: { venue?: OwnedVenueDto; account: { name: string; phone: string }; onSaved: (id: string) => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [problem, setProblem] = useState<string>()
  const [isSaved, setIsSaved] = useState(false)
  const [form, setForm] = useState({
    name: venue?.name ?? '', ownerName: venue?.ownerName ?? account.name, phone: venue?.phone ?? account.phone, addressLine: venue?.addressLine ?? '', area: venue?.area ?? '',
    city: venue?.city ?? '', state: venue?.state ?? '', pincode: venue?.pincode ?? '', venueType: (venue?.venueType ?? 'gym') as string, about: venue?.about ?? '',
    openTime: venue?.openTime ?? '', closeTime: venue?.closeTime ?? '', dayPass: inForm(venue?.dayPassPaise ?? 0),
    latitude: venue ? String(venue.location.latitude) : '', longitude: venue ? String(venue.location.longitude) : '',
  })
  const [image, setImage] = useState(venue?.image ?? '')
  const [has, setHas] = useState<VenueInput['facilities']>(venue?.facilities ?? [])
  const set = (more: Partial<typeof form>) => {
    setIsSaved(false)
    setForm((now) => ({ ...now, ...more }))
  }
  const text = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }), className: box })

  const locate = () =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setProblem(undefined)
        set({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) })
      },
      () => setProblem('This computer could not find its place. Copy the two numbers from Google Maps: right-click your gym there.'),
      { enableHighAccuracy: true, timeout: 15_000 }
    )
  const save = async () => {
    const { latitude, longitude, dayPass, ...rest } = form
    const hasPlace = latitude.trim() !== '' && longitude.trim() !== ''
    const checked = venueInputSchema.safeParse({
      ...rest, image, facilities: has, dayPassPaise: paise(dayPass || '0'), location: { latitude: Number(latitude), longitude: Number(longitude) },
    })
    setProblem(hasPlace ? problemsOf(checked.error) : 'Set the place of the gym on the map.')
    if (!checked.success || !hasPlace) return
    const isDone = await run(async () => {
      const { id } = await vendorApi(venue ? `/fitness/partner/venues/${venue.id}` : '/fitness/partner/venues', ownedVenueSchema, { method: venue ? 'PUT' : 'POST', body: checked.data })
      await onSaved(id)
    })
    setIsSaved(isDone)
  }
  return (
    <form
      noValidate
      className="mx-auto max-w-4xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      {!venue && <p className="text-sm text-slate-500">Tell us about your gym or studio. An admin checks it, and then customers can join and book.</p>}
      <Panel title="Your gym or studio">
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(([key, label]) => (
            <Field key={key} label={label}><input {...text(key)} /></Field>
          ))}
          <Field label="Type"><select {...text('venueType')}>{venueTypes.map((id) => <option key={id} value={id}>{venueTypeNames[id]}</option>)}</select></Field>
        </div>
        <div className="mt-4"><Field label="About (optional)"><textarea rows={3} maxLength={600} {...text('about')} /></Field></div>
      </Panel>
      <Panel title="Photo" note="Customers see it first.">
        <ImageField wide label="Photo of your gym" folder="fitness/venues" value={image} onChange={(path) => { setIsSaved(false); setImage(path) }} upload={(file) => vendorUpload('/fitness/partner/photos', file)} />
      </Panel>
      <Panel
        title="Place on the map" note="Customers near this place find you. Use the button only on a computer that is in the gym."
        action={<button type="button" className={plainButton} onClick={locate}>Use my current location</button>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Latitude"><input inputMode="decimal" {...text('latitude')} /></Field>
          <Field label="Longitude"><input inputMode="decimal" {...text('longitude')} /></Field>
        </div>
        {form.latitude && form.longitude && (
          <a className="mt-3 inline-block text-sm text-blue-600 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${form.latitude},${form.longitude}`)}`}>
            See this place on Google Maps
          </a>
        )}
      </Panel>
      <Panel title="Timings and day pass" note="Leave both times empty when you are always open.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Opens at"><input type="time" {...text('openTime')} /></Field>
          <Field label="Closes at"><input type="time" {...text('closeTime')} /></Field>
          <Field label="Day pass price (₹)" note="0 if you sell none."><input inputMode="decimal" {...text('dayPass')} /></Field>
        </div>
      </Panel>
      <Panel title="What you offer">
        <div className="flex flex-wrap gap-2">
          {facilities.map((name) => {
            const isOn = has.includes(name)
            return (
              <button
                key={name} type="button" aria-pressed={isOn}
                onClick={() => { setIsSaved(false); setHas(isOn ? has.filter((other) => other !== name) : [...has, name]) }}
                className={`rounded-full border px-4 py-2 text-sm font-medium ${isOn ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {name}
              </button>
            )
          })}
        </div>
      </Panel>
      <ActionError error={problem ?? error} />
      <div className="flex items-center gap-4">
        <button type="submit" disabled={busy} className={button}>{busy ? 'Saving…' : venue ? 'Save' : 'Submit for approval'}</button>
        {isSaved && <p role="status" className="text-sm font-medium text-emerald-700">Saved</p>}
      </div>
    </form>
  )
}
