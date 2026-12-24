import { useEffect, useMemo, useState } from 'react'
import { MapPin, Navigation, Truck } from 'lucide-react'
import { z } from 'zod'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import { deskDriverSchema, type DeskDriver } from '@shared/contracts/food/order-desk'
import { zoneAt, zoneSchema, type ZoneDto, type ZonePoint } from '@shared/contracts/food/zones'
import { card, PillTabs, plainButton, SearchBox } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, dateTime, Note, useAction, words } from './parts'
import { DriverMark, Plot, RestaurantMark, usePlot, ZoneShape } from './Plot'

const REFRESH_MS = 30_000

const restaurantsSchema = z.array(ownedRestaurantSchema)
const driversSchema = z.array(deskDriverSchema)
const zonesSchema = z.array(zoneSchema)
const fetchLive = async () => {
  const [restaurants, drivers, zones] = await Promise.all([
    api('/restaurants?status=approved', restaurantsSchema),
    api('/order-desk/drivers', driversSchema),
    api('/zones', zonesSchema),
  ])
  return { restaurants, drivers, zones }
}

type Kind = 'restaurants' | 'drivers'
/** A restaurant or a delivery partner, as this page shows both. */
type Entry = {
  id: string
  name: string
  phone: string
  isOn: boolean
  status: string
  detail: [label: string, value: string]
  place: ZonePoint | null
  address: string
  extra?: string
  restaurant?: OwnedRestaurantDto
}

const restaurantEntry = (restaurant: OwnedRestaurantDto, zones: ZoneDto[]): Entry => ({
  id: restaurant.id,
  name: restaurant.name,
  phone: restaurant.phone,
  isOn: restaurant.isActive && restaurant.isOpen,
  status: !restaurant.isActive ? 'Switched off by admin' : restaurant.isOpen ? 'Accepting orders' : restaurant.closedReason || 'Not accepting',
  detail: ['Zone', zoneAt(zones, restaurant.location)?.name ?? 'No zone'],
  place: restaurant.location,
  address: [restaurant.addressLine, restaurant.area, restaurant.city].filter(Boolean).join(', '),
  restaurant,
})
const driverEntry = (driver: DeskDriver): Entry => ({
  id: driver.id,
  name: driver.name || 'No name',
  phone: driver.phone,
  isOn: driver.isOnline,
  status: driver.isOnline ? 'Online' : 'Offline',
  detail: ['Orders now', driver.orders.join(', ') || 'None'],
  place: driver.location,
  address: driver.locatedAt ? `Last seen ${dateTime(driver.locatedAt)}` : 'Location data not available',
  extra: `Vehicle: ${words(driver.vehicleType)}${driver.vehicleNumber && ` (${driver.vehicleNumber})`}`,
})

const Dot = ({ isOn }: { isOn: boolean }) => <span className={`size-2.5 shrink-0 rounded-full ${isOn ? 'bg-emerald-500' : 'bg-slate-300'}`} />

function Place({ entry, place, zones }: { entry: Entry; place: ZonePoint; zones: ZoneDto[] }) {
  const { latitude, longitude } = place
  const fitTo = useMemo(() => [{ latitude, longitude }], [latitude, longitude])
  const plot = usePlot(fitTo)
  return (
    <div className="space-y-2">
      <Plot plot={plot} label={`Where ${entry.name} is`}>
        {zones.map((zone) => (
          <ZoneShape key={zone.id} plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
        ))}
        {entry.restaurant ? (
          <RestaurantMark plot={plot} place={place} name={entry.name} />
        ) : (
          <DriverMark plot={plot} place={place} name={entry.name} isBusy={entry.detail[1] !== 'None'} isChosen onChoose={() => {}} />
        )}
      </Plot>
      <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
        <MapPin className="size-4 text-rose-500" /> {entry.address}
      </p>
      <Note>
        Lat: {latitude.toFixed(4)}, Lng: {longitude.toFixed(4)}
      </Note>
    </div>
  )
}

function Details({ entry, zones, onChanged }: { entry: Entry; zones: ZoneDto[]; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const { restaurant, place } = entry
  const setActive = (one: OwnedRestaurantDto) => {
    if (one.isActive && !window.confirm(`Switch off ${one.name}? Customers cannot order from it until you switch it on again.`)) return
    void run(async () => {
      await api(`/restaurants/${one.id}`, ownedRestaurantSchema, { method: 'PATCH', body: { isActive: !one.isActive } })
      await onChanged()
    })
  }
  const Icon = restaurant ? MapPin : Truck
  return (
    <div className={`${card} space-y-6 p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="flex size-16 items-center justify-center rounded-full border border-slate-100 bg-slate-50">
            <Icon className="size-7 text-slate-400" />
          </span>
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              {entry.name} <Dot isOn={entry.isOn} />
            </h2>
            <p className="text-sm text-slate-500">{entry.phone}</p>
            {entry.extra && <p className="text-xs font-semibold text-slate-400">{entry.extra}</p>}
          </div>
        </div>
        {restaurant && (
          <button type="button" disabled={busy} onClick={() => setActive(restaurant)} className={plainButton}>
            {busy ? 'Saving...' : restaurant.isActive ? 'Switch off' : 'Switch on'}
          </button>
        )}
      </div>
      <ActionError error={error} />
      <dl className="grid gap-4 sm:grid-cols-2">
        {([['Current status', entry.status], entry.detail] as const).map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-100 p-5">
            <dt className="text-[10px] font-black tracking-widest text-slate-400 uppercase">{label}</dt>
            <dd className="mt-3 text-lg font-bold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {place ? (
        <Place key={entry.id} entry={entry} place={place} zones={zones} />
      ) : (
        <p className="rounded-2xl bg-slate-50 py-16 text-center text-sm text-slate-400">No location on file</p>
      )}
    </div>
  )
}

/** Restaurants and delivery partners as they are now, refreshed every half minute. */
export function LiveOperationsPage() {
  const state = useLoad(fetchLive)
  const { reload } = state
  const [kind, setKind] = useState<Kind>('drivers')
  const [query, setQuery] = useState('')
  const [chosenId, setChosenId] = useState<string>()

  useEffect(() => {
    // A tab nobody is looking at does not ask the server.
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload()
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [reload])

  return (
    <LoadState {...state}>
      {({ restaurants, drivers, zones }) => {
        const entries = kind === 'drivers' ? drivers.map(driverEntry) : restaurants.map((one) => restaurantEntry(one, zones))
        const wanted = query.trim().toLowerCase()
        const shown = entries.filter(({ name, phone }) => `${name} ${phone}`.toLowerCase().includes(wanted))
        const chosen = entries.find(({ id }) => id === chosenId) ?? shown[0]
        const Icon = kind === 'drivers' ? Navigation : MapPin
        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm text-slate-500">Real-time status of restaurants and delivery partners</p>
              <PillTabs
                value={kind}
                onChange={(value) => {
                  setKind(value)
                  setChosenId(undefined)
                }}
                tabs={[
                  { value: 'restaurants', label: 'Restaurants', count: restaurants.length },
                  { value: 'drivers', label: 'Delivery Partners', count: drivers.length },
                ]}
              />
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className={`${card} space-y-4 p-5 lg:col-span-4`}>
                <h2 className="text-lg font-bold text-slate-900">All {kind === 'drivers' ? 'Partners' : 'Restaurants'}</h2>
                <div className="grid">
                  <SearchBox label={`Search ${kind === 'drivers' ? 'partners' : 'restaurants'}...`} value={query} onChange={setQuery} />
                </div>
                <ul className="max-h-[36rem] space-y-2 overflow-y-auto">
                  {shown.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        aria-pressed={entry.id === chosen?.id}
                        onClick={() => setChosenId(entry.id)}
                        className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left ${entry.id === chosen?.id ? 'border-blue-200 bg-blue-50/50' : 'border-transparent hover:bg-slate-50'}`}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100">
                          <Icon className="size-4 text-slate-500" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-slate-900">{entry.name}</span>
                          <span className="block text-xs text-slate-500">{entry.phone}</span>
                        </span>
                        <Dot isOn={entry.isOn} />
                      </button>
                    </li>
                  ))}
                </ul>
                {!shown.length && <p className="py-10 text-center text-sm text-slate-400">No items found.</p>}
              </div>
              <div className="lg:col-span-8">
                {chosen ? (
                  <Details key={chosen.id} entry={chosen} zones={zones} onChanged={reload} />
                ) : (
                  <p className={`${card} py-32 text-center text-slate-400`}>Select an item from the list to view details</p>
                )}
              </div>
            </div>
          </div>
        )
      }}
    </LoadState>
  )
}
