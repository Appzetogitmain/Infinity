import { useMemo, useState } from 'react'
import { Bike, Eye, Map as MapIcon, MapPin, Plus, Search, SquarePen, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import { isInsidePolygon, polygonCentre, zoneSchema, type ZoneDto } from '@shared/contracts/food/zones'
import { pathOf } from '../../../admin/modules'
import { ActionError, Pill, Switch, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ConfirmWindow } from './documentParts'
import { api, dateTime } from './parts'
import { Legend, Plot, RestaurantMark, useGoogleKey, usePlot, ZoneShape } from './Plot'
import { areaOf } from './ZoneEditor'
import { ZoneForm } from './ZoneForm'
import { GoogleZoneMap, zoneButton, zoneCard, ZoneHeader, zoneInput, type MapMark, type MapZone } from './ZoneMap'

const zonesSchema = z.array(zoneSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const fetchPage = async () => {
  const [zones, restaurants] = await Promise.all([api('/zones', zonesSchema), api('/restaurants?status=approved', restaurantsSchema)])
  return { zones, restaurants }
}

/** Each zone has its own colour on the map of all of them. */
const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']

type Open = { what: 'form'; zone?: ZoneDto } | { what: 'view'; zone: ZoneDto } | { what: 'map' }

export function DeliveryZonesPage() {
  const state = useLoad(fetchPage)
  /** What is shown instead of the list. */
  const [open, setOpen] = useState<Open>()
  const close = () => setOpen(undefined)
  return (
    <LoadState {...state}>
      {({ zones, restaurants }) => {
        if (open?.what === 'form') {
          return (
            <ZoneForm
              zone={open.zone}
              zones={zones}
              restaurants={restaurants}
              onClose={close}
              onSaved={async () => {
                await state.reload()
                close()
              }}
            />
          )
        }
        if (open?.what === 'view') return <ViewZone zone={open.zone} restaurants={restaurants} onClose={close} />
        if (open?.what === 'map') return <AllZones zones={zones} restaurants={restaurants} onClose={close} />
        return <List zones={zones} reload={state.reload} onOpen={setOpen} />
      }}
    </LoadState>
  )
}

function List({ zones, reload, onOpen }: { zones: ZoneDto[]; reload: () => Promise<void>; onOpen: (open: Open) => void }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [removing, setRemoving] = useState<ZoneDto>()
  const wanted = query.trim().toLowerCase()
  const shown = zones.filter((zone) => `${zone.name} ${zone.city} ${zone.notes}`.toLowerCase().includes(wanted))

  const setActive = ({ id, name, city, notes, polygon }: ZoneDto, isActive: boolean) =>
    run(async () => {
      await api(`/zones/${id}`, zoneSchema, { method: 'PUT', body: { name, city, notes, polygon, isActive } })
      await reload()
    })
  const remove = async ({ id }: ZoneDto) => {
    const isDone = await run(async () => {
      await api(`/zones/${id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
    if (isDone) setRemoving(undefined)
  }
  const add = (
    <button type="button" onClick={() => onOpen({ what: 'form' })} className={`${zoneButton} bg-blue-600 hover:bg-blue-700`}>
      <Plus className="size-5" /> Add Zone
    </button>
  )

  return (
    <div className="space-y-6">
      <ZoneHeader title="Zone Setup Restaurant" note="Manage delivery zones for restaurants">
        <Link to={pathOf('food', 'zone-setup/delivery-boy-view')} className={`${zoneButton} bg-purple-600 hover:bg-purple-700`}>
          <Bike className="size-5" /> Delivery Partner View
        </Link>
        <button type="button" onClick={() => onOpen({ what: 'map' })} className={`${zoneButton} bg-green-600 hover:bg-green-700`}>
          <MapIcon className="size-5" /> View Map
        </button>
        {add}
      </ZoneHeader>
      <div className={`${zoneCard} p-4`}>
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
          <input aria-label="Search zones by name or city" placeholder="Search zones by name or city..." value={query} onChange={(e) => setQuery(e.target.value)} className={`${zoneInput} pl-10`} />
        </div>
      </div>
      {!removing && <ActionError error={error} />}
      {!shown.length ? (
        <div className={`${zoneCard} flex flex-col items-center p-12 text-center`}>
          <MapPin className="mb-4 size-16 text-slate-400" />
          <h3 className="mb-2 text-lg font-semibold text-slate-900">No zones found</h3>
          <p className="mb-6 text-slate-600">{query ? 'Try adjusting your search.' : 'Create your first delivery zone to get started.'}</p>
          {!query && add}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((zone) => (
            <article key={zone.id} className={`${zoneCard} p-6 transition-shadow hover:shadow-md`}>
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="mb-1 truncate text-lg font-semibold text-slate-900">{zone.name}</h3>
                  <p className="truncate text-sm text-slate-600">{zone.city}</p>
                </div>
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['View', Eye, 'hover:bg-blue-50 hover:text-blue-600', () => onOpen({ what: 'view', zone })],
                      ['Edit', SquarePen, 'hover:bg-green-50 hover:text-green-600', () => onOpen({ what: 'form', zone })],
                      ['Delete', Trash2, 'hover:bg-red-50 hover:text-red-600', () => setRemoving(zone)],
                    ] as const
                  ).map(([label, Icon, hover, onClick]) => (
                    <button key={label} type="button" title={label} aria-label={`${label} ${zone.name}`} onClick={onClick} className={`rounded-lg p-2 text-slate-600 transition-colors ${hover}`}>
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
              </div>
              <dl className="space-y-2 text-sm">
                {[
                  ['Area', areaOf(zone.polygon)],
                  ['Points', zone.polygon.length],
                  ['Restaurants inside', zone.restaurantCount],
                  ['Partners online', zone.driverCount],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between">
                    <dt className="text-slate-600">{label}:</dt>
                    <dd className="font-medium text-slate-900">{value}</dd>
                  </div>
                ))}
                <div className="flex items-center justify-between">
                  <dt className="text-slate-600">Status:</dt>
                  <dd className="flex items-center gap-2">
                    <Pill tone={zone.isActive ? 'green' : 'grey'}>{zone.isActive ? 'Active' : 'Inactive'}</Pill>
                    <Switch label={`${zone.name} is active`} on={zone.isActive} disabled={busy} onChange={(isActive) => void setActive(zone, isActive)} />
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
      {removing && (
        <ConfirmWindow
          title={`Delete "${removing.name}"?`}
          note="This cannot be undone. A zone with approved restaurants inside is not deleted: switch it off instead. Menu categories limited to this zone become visible in every zone."
          submit="Delete zone"
          busy={busy}
          error={error}
          onClose={() => setRemoving(undefined)}
          onSubmit={() => void remove(removing)}
        />
      )}
    </div>
  )
}

/** One zone: its details beside its map. */
function ViewZone({ zone, restaurants, onClose }: { zone: ZoneDto; restaurants: OwnedRestaurantDto[]; onClose: () => void }) {
  const [mapKey, toFreeMap] = useGoogleKey()
  const inside = useMemo(() => restaurants.filter((r) => isInsidePolygon(r.location, zone.polygon)), [restaurants, zone])
  const marks = useMemo<MapMark[]>(() => inside.map((r) => ({ id: r.id, name: r.name, location: r.location, details: [r.addressLine, r.city] })), [inside])
  const centre = polygonCentre(zone.polygon)
  const plot = usePlot(zone.polygon)
  return (
    <div className="space-y-6">
      <ZoneHeader title="View Zone" note={zone.name} onBack={onClose} />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <section className={`${zoneCard} space-y-4 p-6`}>
          <h3 className="text-lg font-semibold text-slate-900">Zone Details</h3>
          {[
            ['Name', zone.name],
            ['City', zone.city],
            ['Area', areaOf(zone.polygon)],
            ['Points', zone.polygon.length],
            ['Center point', centre ? `${centre.latitude.toFixed(6)}, ${centre.longitude.toFixed(6)}` : '—'],
            [`Restaurants inside (${inside.length})`, inside.map((r) => r.name).join(', ') || 'none'],
            ['Notes', zone.notes || '—'],
            ['Added', dateTime(zone.createdAt)],
            ['Last changed', dateTime(zone.updatedAt)],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="mb-1 text-sm font-semibold text-slate-700">{label}</p>
              <p className="text-sm text-slate-900">{value}</p>
            </div>
          ))}
          <div>
            <p className="mb-1 text-sm font-semibold text-slate-700">Status</p>
            <Pill tone={zone.isActive ? 'green' : 'grey'}>{zone.isActive ? 'Active' : 'Inactive'}</Pill>
          </div>
        </section>
        <section className={`${zoneCard} p-6 lg:col-span-2`}>
          <h3 className="mb-4 text-lg font-semibold text-slate-900">Zone Map</h3>
          {mapKey ? (
            <GoogleZoneMap mapKey={mapKey} onFail={toFreeMap} zones={[]} marks={marks} draft={{ points: zone.polygon, hasDots: true }} fitTo={zone.polygon} />
          ) : (
            mapKey === null && (
              <Plot plot={plot} label={`Drawing of ${zone.name}`}>
                <ZoneShape plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
                {inside.map((r) => (
                  <RestaurantMark key={r.id} plot={plot} place={r.location} name={r.name} />
                ))}
              </Plot>
            )
          )}
        </section>
      </div>
    </div>
  )
}

/** Every zone and approved restaurant on one map. */
function AllZones({ zones, restaurants, onClose }: { zones: ZoneDto[]; restaurants: OwnedRestaurantDto[]; onClose: () => void }) {
  const [mapKey, toFreeMap] = useGoogleKey()
  const shapes = useMemo<MapZone[]>(
    () =>
      zones.map((zone, index) => ({
        id: zone.id,
        name: zone.name,
        polygon: zone.polygon,
        color: zone.isActive ? colors[index % colors.length]! : '#94a3b8',
        details: [`City: ${zone.city}`, `Area: ${areaOf(zone.polygon)}`, `Points: ${zone.polygon.length}`, `Status: ${zone.isActive ? 'Active' : 'Inactive'}`],
      })),
    [zones]
  )
  const marks = useMemo<MapMark[]>(
    () => restaurants.map((r) => ({ id: r.id, name: r.name, location: r.location, details: [r.addressLine, r.city, `Owner: ${r.ownerName}`] })),
    [restaurants]
  )
  const fitTo = useMemo(() => [...zones.flatMap((zone) => zone.polygon), ...restaurants.map((r) => r.location)], [zones, restaurants])
  const plot = usePlot(fitTo)
  const active = zones.filter((zone) => zone.isActive)
  const outside = restaurants.filter((r) => !active.some((zone) => isInsidePolygon(r.location, zone.polygon)))
  return (
    <div className="space-y-6">
      <ZoneHeader title="All Zones Map" note="View all restaurant delivery zones on map" tone="bg-blue-500" onBack={onClose} />
      <div className={`${zoneCard} space-y-4 p-4`}>
        {mapKey ? (
          <GoogleZoneMap mapKey={mapKey} onFail={toFreeMap} zones={shapes} marks={marks} fitTo={fitTo} hasSearch height="h-[calc(100vh-250px)] min-h-[600px]" />
        ) : (
          mapKey === null && (
            <>
              <Plot plot={plot} label="Map of all zones">
                {zones.map((zone) => (
                  <ZoneShape key={zone.id} plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
                ))}
                {restaurants.map((r) => (
                  <RestaurantMark key={r.id} plot={plot} place={r.location} name={r.name} />
                ))}
              </Plot>
              <Legend items={[['active', 'Active zone'], ['inactive', 'Zone that is switched off'], ['restaurant', 'Approved restaurant']]} />
            </>
          )
        )}
        <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Map Information</h3>
          <p>
            Total zones: <strong>{zones.length}</strong>, {active.length} active.{mapKey ? ' Click on a zone to see its details.' : ''}
          </p>
          <p>
            Total restaurants: <strong>{restaurants.length}</strong>.{mapKey ? ' Click on a red marker to see the restaurant.' : ''}
          </p>
          {active.length > 0 && outside.length > 0 && <p>Outside every active zone: {outside.map((r) => r.name).join(', ')}.</p>}
          <p>
            {active.length
              ? 'Customers outside every active zone see no restaurants. Dish lists and the checkout do not check zones yet.'
              : 'No zone is active, so every place is served. The first active zone limits the list of restaurants to the zones.'}
          </p>
        </div>
      </div>
    </div>
  )
}
