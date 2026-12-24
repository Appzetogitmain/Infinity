import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { ownedRestaurantSchema } from '@shared/contracts/food'
import { liveDriverSchema, zoneSchema, type LiveDriverDto } from '@shared/contracts/food/zones'
import { Bike, CircleCheck, MapPin, Package } from 'lucide-react'
import { Panel, plainButton, SearchBox, StatCards } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Badge, words } from './parts'
import { DriverMark, Legend, Plot, RestaurantMark, usePlot, ZoneShape } from './Plot'

const REFRESH_MS = 15_000

const zonesSchema = z.array(zoneSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const driversSchema = z.array(liveDriverSchema)
const fetchLive = async () => {
  const [zones, restaurants, drivers] = await Promise.all([
    api('/zones', zonesSchema),
    api('/restaurants?status=approved', restaurantsSchema),
    api('/live/drivers', driversSchema),
  ])
  return { zones, restaurants, drivers, at: new Date().toISOString() }
}
type Live = Awaited<ReturnType<typeof fetchLive>>

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
/** How old a position was when the page last refreshed. */
function ago(iso: string, now: string) {
  const seconds = Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 1000))
  return seconds < 60 ? 'just now' : `${Math.floor(seconds / 60)} min ago`
}

function DriverCard({ driver, now, hasZones, isChosen, onChoose }: { driver: LiveDriverDto; now: string; hasZones: boolean; isChosen: boolean; onChoose: () => void }) {
  const { order } = driver
  return (
    <li>
      <button
        type="button"
        aria-pressed={isChosen}
        onClick={onChoose}
        className={`w-full space-y-1 rounded-xl border px-4 py-3 text-left text-sm hover:bg-slate-50 ${isChosen ? 'border-slate-900' : 'border-slate-200'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{driver.name || 'No name'}</span>
          <span className={`size-2.5 shrink-0 rounded-full ${order ? 'bg-amber-500' : 'bg-emerald-600'}`} />
        </div>
        <div className="text-xs text-slate-500">
          {driver.phone} · {words(driver.vehicleType)} {driver.vehicleNumber}
        </div>
        <div className="text-xs text-slate-500">
          Seen {ago(driver.locatedAt, now)}
          {hasZones && ` · ${driver.zone ? driver.zone.name : 'Outside every active zone'}`}
        </div>
        {order ? (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="font-medium">{order.number}</span>
            <span className="text-slate-500">{order.restaurantName}</span>
            <Badge value={order.status} />
          </div>
        ) : (
          <div className="pt-1 text-xs text-slate-500">No order now</div>
        )}
      </button>
    </li>
  )
}

function LiveMap({ zones, restaurants, drivers, at, reload }: Live & { reload: () => Promise<void> }) {
  /** The driver picked in the list or on the drawing. */
  const [chosen, setChosen] = useState<string>()
  const [query, setQuery] = useState('')
  const fitTo = useMemo(
    () => [
      ...zones.flatMap((zone) => zone.polygon),
      ...restaurants.map((restaurant) => restaurant.location),
      ...drivers.map((driver) => driver.location),
    ],
    [zones, restaurants, drivers]
  )
  const plot = usePlot(fitTo)
  const choose = (id: string) => setChosen((now) => (now === id ? undefined : id))
  const busy = drivers.filter((driver) => driver.order).length
  const hasZones = zones.some((zone) => zone.isActive)

  const found = drivers.filter((driver) =>
    `${driver.name} ${driver.phone} ${driver.vehicleNumber} ${driver.order?.number ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())
  )

  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Online now', value: drivers.length, icon: Bike },
          { label: 'On an order', value: busy, icon: Package, tone: 'amber' },
          { label: 'Free', value: drivers.length - busy, icon: CircleCheck, tone: 'green' },
          // Without an active zone nobody is outside one.
          ...(hasZones
            ? [{ label: 'Outside every active zone', value: drivers.filter((driver) => !driver.zone).length, icon: MapPin, tone: 'violet' as const }]
            : []),
        ]}
      />
      <Panel
        title="Delivery Boy View"
        note="Zones, restaurants and approved partners who are online and whose phone reported its place in the last 10 minutes."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <SearchBox label="Search a partner or an order" value={query} onChange={setQuery} />
            <button type="button" className={plainButton} onClick={() => void reload()}>
              Refresh now
            </button>
          </div>
        }
      >
        <p className="mb-4 text-xs text-slate-500">
          Last refreshed at {clock(at)}. Refreshes every {REFRESH_MS / 1000} seconds. Total zones: {zones.length}.
        </p>
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-2">
            <Plot plot={plot} label="Drawing of zones, restaurants and online delivery partners">
              {zones.map((zone) => (
                <ZoneShape key={zone.id} plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
              ))}
              {restaurants.map((restaurant) => (
                <RestaurantMark key={restaurant.id} plot={plot} place={restaurant.location} name={restaurant.name} />
              ))}
              {found.map((driver) => (
                <DriverMark
                  key={driver.accountId}
                  plot={plot}
                  place={driver.location}
                  name={driver.name || 'No name'}
                  isBusy={!!driver.order}
                  isChosen={driver.accountId === chosen}
                  onChoose={() => choose(driver.accountId)}
                />
              ))}
            </Plot>
            <Legend
              items={[
                ['free', 'Partner, free'],
                ['busy', 'Partner, on an order'],
                ['restaurant', 'Approved restaurant'],
                ['active', 'Zone'],
                ['inactive', 'Zone, switched off'],
              ]}
            />
          </div>
          {found.length ? (
            <ul className="max-h-[36rem] space-y-2 overflow-y-auto">
              {found.map((driver) => (
                <DriverCard
                  key={driver.accountId}
                  driver={driver}
                  now={at}
                  hasZones={hasZones}
                  isChosen={driver.accountId === chosen}
                  onChoose={() => choose(driver.accountId)}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
              {drivers.length
                ? 'No online partner matches the search.'
                : 'No delivery partner is online. A partner shows here when they go online in the driver app with location turned on.'}
            </p>
          )}
        </div>
      </Panel>
    </div>
  )
}

export function LiveMapPage() {
  const state = useLoad(fetchLive)
  const { reload } = state
  useEffect(() => {
    // A tab nobody is looking at does not ask the server.
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload()
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [reload])
  return <LoadState {...state}>{(data) => <LiveMap {...data} reload={reload} />}</LoadState>
}
