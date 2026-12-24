import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, CircleCheck } from 'lucide-react'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import type { AdminRestaurantInput } from '@shared/contracts/food/restaurants'
import type { ZoneDto, ZonePoint } from '@shared/contracts/food/zones'
import { ActionError, box, button, card, Field, ImageField, Panel, plainButton, useAction } from '../../../admin/look'
import { api } from './parts'
import { Legend, PlaceMark, placeUnder, Plot, usePlot, ZoneShape } from './Plot'
import { HoursEditor, hoursProblem } from './RestaurantHours'
import { zoneOf } from './restaurantParts'

const steps = ['Restaurant & owner', 'Licences & timings', 'Address & place']

/** The place is text while it is typed, and so are the cuisines. */
type Form = Omit<AdminRestaurantInput, 'location' | 'cuisines'> & { latitude: string; longitude: string; cuisines: string; ownerPhone: string }

const empty: Form = {
  name: '', ownerName: '', ownerPhone: '', phone: '', addressLine: '', area: '', city: '', state: '', pincode: '', latitude: '', longitude: '',
  cuisines: '', isPureVeg: false, fssaiNumber: '', gstNumber: '', priceIncludesGst: false, description: '', coverImage: '', logo: '',
  prepMinutes: 30, openingHours: {}, holidays: [], serviceRadiusKm: null,
}
const toForm = (r: OwnedRestaurantDto): Form => ({
  name: r.name, ownerName: r.ownerName, ownerPhone: '', phone: r.phone, addressLine: r.addressLine, area: r.area, city: r.city, state: r.state,
  pincode: r.pincode, latitude: String(r.location.latitude), longitude: String(r.location.longitude), cuisines: r.cuisines.join(', '),
  isPureVeg: r.isPureVeg, fssaiNumber: r.fssaiNumber, gstNumber: r.gstNumber, priceIncludesGst: r.priceIncludesGst, description: r.description,
  coverImage: r.coverImage, logo: r.logo, prepMinutes: r.prepMinutes, openingHours: r.openingHours, holidays: r.holidays, serviceRadiusKm: r.serviceRadiusKm,
})

/** The typed place, or undefined while it is not one. */
function placeOf({ latitude, longitude }: Form): ZonePoint | undefined {
  if (!latitude.trim() || !longitude.trim()) return undefined
  const place = { latitude: Number(latitude), longitude: Number(longitude) }
  return Math.abs(place.latitude) <= 90 && Math.abs(place.longitude) <= 180 ? place : undefined
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 sm:grid-cols-2">{children}</div>
const Choice = <T,>({ name, value, options, onChange }: { name: string; value: T; options: [value: T, label: string][]; onChange: (value: T) => void }) => (
  <div className="flex flex-wrap gap-6 text-sm text-slate-700">
    {options.map(([each, label]) => (
      <label key={label} className="flex items-center gap-2">
        <input type="radio" name={name} checked={each === value} onChange={() => onChange(each)} className="size-4" /> {label}
      </label>
    ))}
  </div>
)

/** Adds a restaurant in three steps, or changes one on a single page. */
export function RestaurantForm({ restaurant, zones, onClose, onSaved }: {
  restaurant: OwnedRestaurantDto | undefined
  zones: ZoneDto[]
  onClose: () => void
  onSaved: (saved: OwnedRestaurantDto) => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<Form>(() => (restaurant ? toForm(restaurant) : empty))
  const [hasGst, setHasGst] = useState(!!restaurant?.gstNumber)
  const [step, setStep] = useState(0)
  const set = (part: Partial<Form>) => setForm((now) => ({ ...now, ...part }))
  const isNew = !restaurant
  const shows = (index: number) => !isNew || step === index
  const place = placeOf(form)
  const wrongHours = hoursProblem(form.openingHours)
  const problem = (shows(1) && wrongHours) || (shows(2) && !place ? 'Mark the place of the restaurant on the drawing, or type it.' : '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (isNew && step < steps.length - 1) {
      setStep(step + 1)
      window.scrollTo({ top: 0 })
      return
    }
    // The API takes what it knows and leaves out the text of the two numbers.
    const { ownerPhone, ...rest } = form
    const body = {
      ...rest,
      location: place,
      cuisines: form.cuisines.split(',').map((name) => name.trim()).filter(Boolean),
      gstNumber: hasGst ? form.gstNumber : '',
      ...(isNew ? { ownerPhone } : {}),
    }
    await run(async () => {
      const path = `/restaurants${restaurant ? `/${restaurant.id}` : ''}`
      await onSaved(await api(path, ownedRestaurantSchema, { method: restaurant ? 'PUT' : 'POST', body }))
    })
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-6">
      <div className={`${card} space-y-5 p-6`}>
        <div className="flex items-center gap-4">
          <button type="button" aria-label="Back to the list" onClick={onClose} className={`${plainButton} px-3`}>
            <ArrowLeft className="size-4" />
          </button>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{restaurant ? `Edit ${restaurant.name}` : 'Add New Restaurant'}</h2>
            <p className="text-xs text-slate-500">
              {isNew
                ? `Step ${step + 1} of ${steps.length}: ${steps[step]}. It is approved as soon as it is created.`
                : 'Customers see a change at once. The owner keeps their own login.'}
            </p>
          </div>
        </div>
        {isNew && <Steps step={step} />}
      </div>

      {shows(0) && (
        <>
          <Panel title="Restaurant details">
            <div className="space-y-4">
              <Grid>
                <Field label="Restaurant name *">
                  <input required minLength={2} maxLength={120} placeholder="Customers will see this name" value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
                </Field>
                <Field label="Cuisines" note="Separate them with a comma.">
                  <input placeholder="North Indian, Chinese" value={form.cuisines} onChange={(e) => set({ cuisines: e.target.value })} className={box} />
                </Field>
              </Grid>
              <Field label="Description (optional)">
                <textarea rows={3} maxLength={500} placeholder="A line or two about the restaurant" value={form.description} onChange={(e) => set({ description: e.target.value })} className={box} />
              </Field>
              <Grid>
                <ImageField label="Logo (optional)" folder="food/restaurants" value={form.logo} onChange={(logo) => set({ logo })} note="A square picture. JPG, PNG or WebP, up to 5 MB." />
                <ImageField wide label="Cover photo (optional)" folder="food/restaurants" value={form.coverImage} onChange={(coverImage) => set({ coverImage })} />
              </Grid>
              <Choice name="veg" value={form.isPureVeg} options={[[true, 'Pure veg'], [false, 'Veg and non-veg']]} onChange={(isPureVeg) => set({ isPureVeg })} />
            </div>
          </Panel>
          <Panel title="Owner">
            <Grid>
              <Field label="Owner name *">
                <input required minLength={2} maxLength={80} placeholder="Owner full name" value={form.ownerName} onChange={(e) => set({ ownerName: e.target.value })} className={box} />
              </Field>
              {isNew && (
                <Field label="Owner mobile *" note="The owner signs in to the partner app with this number.">
                  <input required type="tel" maxLength={20} placeholder="10-digit mobile number" value={form.ownerPhone} onChange={(e) => set({ ownerPhone: e.target.value })} className={box} />
                </Field>
              )}
              <Field label="Restaurant contact number *" note="Customers and delivery partners call this number.">
                <input required type="tel" maxLength={20} placeholder="10-digit contact number" value={form.phone} onChange={(e) => set({ phone: e.target.value })} className={box} />
              </Field>
            </Grid>
          </Panel>
        </>
      )}

      {shows(1) && (
        <>
          <Panel title="FSSAI and GST" note="The papers themselves are uploaded in the details of the restaurant.">
            <div className="space-y-4">
              <Grid>
                <Field label="FSSAI number *">
                  <input required inputMode="numeric" pattern="\d{14}" title="14 digits" maxLength={14} placeholder="14-digit licence number" value={form.fssaiNumber} onChange={(e) => set({ fssaiNumber: e.target.value })} className={box} />
                </Field>
                {hasGst && (
                  <Field label="GST number *">
                    <input required minLength={15} maxLength={15} placeholder="15 letters and digits" value={form.gstNumber} onChange={(e) => set({ gstNumber: e.target.value.toUpperCase() })} className={box} />
                  </Field>
                )}
              </Grid>
              <Choice name="gst" value={hasGst} options={[[true, 'GST registered'], [false, 'Not registered']]} onChange={setHasGst} />
              <Choice
                name="prices"
                value={form.priceIncludesGst}
                options={[[true, 'Menu prices include GST'], [false, 'GST is added to menu prices']]}
                onChange={(priceIncludesGst) => set({ priceIncludesGst })}
              />
            </div>
          </Panel>
          <Panel title="Timings">
            <div className="space-y-6">
              <Grid>
                <Field label="Preparation time (minutes) *">
                  <input type="number" required min={5} max={180} value={form.prepMinutes} onChange={(e) => set({ prepMinutes: Number(e.target.value) })} className={box} />
                </Field>
              </Grid>
              <HoursEditor hours={form.openingHours} onChange={(openingHours) => set({ openingHours })} />
            </div>
          </Panel>
        </>
      )}

      {shows(2) && (
        <Panel title="Location">
          <div className="space-y-6">
            <Field label="Address *">
              <input required minLength={3} maxLength={200} placeholder="Shop, building and street" value={form.addressLine} onChange={(e) => set({ addressLine: e.target.value })} className={box} />
            </Field>
            <Grid>
              <Field label="Area">
                <input maxLength={100} value={form.area} onChange={(e) => set({ area: e.target.value })} className={box} />
              </Field>
              <Field label="City *">
                <input required minLength={2} maxLength={80} value={form.city} onChange={(e) => set({ city: e.target.value })} className={box} />
              </Field>
              <Field label="State *">
                <input required minLength={2} maxLength={80} value={form.state} onChange={(e) => set({ state: e.target.value })} className={box} />
              </Field>
              <Field label="Pincode *">
                <input required inputMode="numeric" pattern="[1-9]\d{5}" title="6 digits" maxLength={6} value={form.pincode} onChange={(e) => set({ pincode: e.target.value })} className={box} />
              </Field>
              <Field label="Delivers up to (km)" note="Empty: the limit of the platform.">
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={0.1}
                  value={form.serviceRadiusKm ?? ''}
                  onChange={(e) => set({ serviceRadiusKm: e.target.value ? Number(e.target.value) : null })}
                  className={box}
                />
              </Field>
            </Grid>
            <PlacePicker form={form} place={place} zones={zones} onChange={set} />
          </div>
        </Panel>
      )}

      <div className={`${card} sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-4 p-4`}>
        <button type="button" disabled={busy} className={plainButton} onClick={() => (isNew && step > 0 ? setStep(step - 1) : onClose())}>
          {isNew && step > 0 ? 'Back' : 'Cancel'}
        </button>
        <div className="min-w-0 flex-1 text-sm text-slate-500">{error ? <ActionError error={error} /> : problem}</div>
        <button type="submit" disabled={busy || !!problem} className={button}>
          {!isNew ? (busy ? 'Saving…' : 'Save changes') : step < steps.length - 1 ? 'Continue' : busy ? 'Creating…' : 'Create Restaurant'}
        </button>
      </div>
    </form>
  )
}

const Steps = ({ step }: { step: number }) => (
  <ol className="flex items-center">
    {steps.map((title, index) => (
      <li key={title} className="flex flex-1 items-center last:flex-none">
        <span
          className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
            index < step ? 'bg-emerald-500 text-white' : index === step ? 'bg-blue-600 text-white ring-4 ring-blue-600/15' : 'bg-slate-200 text-slate-500'
          }`}
        >
          {index < step ? <CircleCheck className="size-4" /> : index + 1}
        </span>
        <span className={`ml-2 hidden text-sm font-medium sm:block ${index === step ? 'text-slate-900' : 'text-slate-400'}`}>{title}</span>
        {index < steps.length - 1 && <span className={`mx-3 h-0.5 flex-1 rounded ${index < step ? 'bg-emerald-400' : 'bg-slate-200'}`} />}
      </li>
    ))}
  </ol>
)

/** Where the restaurant stands: a click on the drawing of the zones, or two numbers copied from a map. */
function PlacePicker({ form, place, zones, onChange }: { form: Form; place: ZonePoint | undefined; zones: ZoneDto[]; onChange: (part: Partial<Form>) => void }) {
  /** The place when the drawing opened: the view does not jump at every click. */
  const [first] = useState(place)
  const fitTo = useMemo(() => [...zones.flatMap((zone) => zone.polygon), ...(first ? [first] : [])], [zones, first])
  const plot = usePlot(fitTo)
  const zone = place && zoneOf(zones, { location: place })
  return (
    <div className="space-y-4">
      <Grid>
        <Field label="Latitude *" note="In Google Maps, right-click the place to copy both numbers.">
          <input required inputMode="decimal" placeholder="22.719600" value={form.latitude} onChange={(e) => onChange({ latitude: e.target.value })} className={box} />
        </Field>
        <Field label="Longitude *">
          <input required inputMode="decimal" placeholder="75.857700" value={form.longitude} onChange={(e) => onChange({ longitude: e.target.value })} className={box} />
        </Field>
      </Grid>
      <Plot
        plot={plot}
        label="Drawing of the zones, to mark the place of the restaurant"
        isEditable
        onPointerDown={(event) => {
          const spot = event.button === 0 && placeUnder(event, plot)
          if (spot) onChange({ latitude: String(spot.latitude), longitude: String(spot.longitude) })
        }}
      >
        {zones.map((each) => (
          <ZoneShape key={each.id} plot={plot} name={each.name} polygon={each.polygon} shape={each.isActive ? 'active' : 'inactive'} />
        ))}
        {place && <PlaceMark plot={plot} place={place} />}
      </Plot>
      <Legend items={[['active', 'Active zone'], ['inactive', 'Zone that is switched off'], ['place', 'This restaurant']]} />
      {place && (
        <p className={`text-sm font-medium ${zone ? 'text-emerald-700' : 'text-amber-700'}`}>
          {zone ? `Inside the zone "${zone.name}".` : 'No active zone covers this place.'}
        </p>
      )}
    </div>
  )
}
