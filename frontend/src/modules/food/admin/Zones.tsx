import { useMemo, useState } from 'react'
import { ArrowLeft, Bike, CircleCheck, CirclePause, Eye, Hexagon, Layers, Map, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import { isInsidePolygon, zoneSchema, type ZoneDto } from '@shared/contracts/food/zones'
import { pathOf } from '../../../admin/modules'
import {
  ActionError, AddButton, card, IconButton, Pill, PillTabs, plainButton, SearchBox, StatCards, Switch, Toolbar, useAction, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ConfirmWindow } from './documentParts'
import { api, dateTime } from './parts'
import { Legend, Plot, RestaurantMark, usePlot, ZoneShape } from './Plot'
import { areaOf } from './ZoneEditor'
import { ZoneForm } from './ZoneForm'

const zonesSchema = z.array(zoneSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const fetchPage = async () => {
  const [zones, restaurants] = await Promise.all([api('/zones', zonesSchema), api('/restaurants?status=approved', restaurantsSchema)])
  return { zones, restaurants }
}

type Filter = 'all' | 'active' | 'inactive'
type Open = { what: 'form'; zone?: ZoneDto } | { what: 'map' }

export function DeliveryZonesPage() {
  const state = useLoad(fetchPage)
  /** What is shown instead of the list. */
  const [open, setOpen] = useState<Open>()
  const close = () => setOpen(undefined)
  return (
    <LoadState {...state}>
      {({ zones, restaurants }) => {
        if (open?.what === 'map') return <AllZones zones={zones} restaurants={restaurants} onClose={close} />
        if (open) {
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
        return <List zones={zones} restaurants={restaurants} reload={state.reload} onOpen={setOpen} />
      }}
    </LoadState>
  )
}

function List({ zones, restaurants, reload, onOpen }: Awaited<ReturnType<typeof fetchPage>> & { reload: () => Promise<void>; onOpen: (open: Open) => void }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [viewing, setViewing] = useState<ZoneDto>()
  const [removing, setRemoving] = useState<ZoneDto>()
  const active = zones.filter((zone) => zone.isActive).length
  const wanted = query.trim().toLowerCase()
  const shown = zones.filter(
    (zone) => (filter === 'all' || zone.isActive === (filter === 'active')) && `${zone.name} ${zone.city} ${zone.notes}`.toLowerCase().includes(wanted)
  )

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

  return (
    <div className="space-y-6">
      <Toolbar
        note={
          active
            ? 'Customers outside every active zone see no restaurants. Dish lists and the checkout do not check zones yet.'
            : 'No zone is active, so every place is served. The first active zone limits the list of restaurants to the zones.'
        }
      >
        <Link to={pathOf('food', 'zone-setup/delivery-boy-view')} className={plainButton}>
          <Bike className="size-4" /> Delivery partner view
        </Link>
        <button type="button" className={plainButton} onClick={() => onOpen({ what: 'map' })}>
          <Map className="size-4" /> All zones map
        </button>
        <AddButton label="Add zone" onClick={() => onOpen({ what: 'form' })} />
      </Toolbar>
      <StatCards
        stats={[
          { label: 'Total zones', value: zones.length, icon: Layers, tone: 'violet' },
          { label: 'Active', value: active, icon: CircleCheck, tone: 'green' },
          { label: 'Inactive', value: zones.length - active, icon: CirclePause, tone: 'grey' },
        ]}
      />
      <Toolbar>
        <SearchBox label="Search zones by name or city" value={query} onChange={setQuery} />
        <PillTabs
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
        />
      </Toolbar>
      {!removing && <ActionError error={error} />}
      {!shown.length && (
        <div className={`${card} p-14 text-center`}>
          <p className="text-lg font-semibold text-slate-900">{zones.length ? 'No zones match' : 'No zones yet'}</p>
          <p className="mt-1 text-sm text-slate-500">{zones.length ? 'Try a different search or filter.' : 'Draw your first delivery area with "Add zone".'}</p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((zone) => (
          <article key={zone.id} className={`${card} p-5 ${zone.isActive ? '' : 'opacity-75'}`}>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${zone.isActive ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-400'}`}>
                  <Hexagon className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-slate-900">{zone.name}</h3>
                  <p className="truncate text-xs text-slate-500">{zone.city}</p>
                </div>
              </div>
              <Pill tone={zone.isActive ? 'green' : 'grey'}>{zone.isActive ? 'Active' : 'Inactive'}</Pill>
            </div>
            <dl className="mb-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
              {[
                ['Boundary', `${zone.polygon.length} corners`],
                ['Area', areaOf(zone.polygon)],
                ['Restaurants inside', zone.restaurantCount],
                ['Partners online', zone.driverCount],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="font-medium text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <Switch label={`${zone.name} is active`} on={zone.isActive} disabled={busy} onChange={(isActive) => void setActive(zone, isActive)} />
                {zone.isActive ? 'On' : 'Off'}
              </span>
              <div className="flex gap-1">
                <IconButton icon={Eye} tone="grey" label={`View ${zone.name}`} onClick={() => setViewing(zone)} />
                <IconButton icon={Pencil} label={`Edit ${zone.name}`} onClick={() => onOpen({ what: 'form', zone })} />
                <IconButton icon={Trash2} tone="red" label={`Delete ${zone.name}`} onClick={() => setRemoving(zone)} />
              </div>
            </div>
          </article>
        ))}
      </div>
      {viewing && <ZoneWindow zone={viewing} restaurants={restaurants} onClose={() => setViewing(undefined)} />}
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

function ZoneWindow({ zone, restaurants, onClose }: { zone: ZoneDto; restaurants: OwnedRestaurantDto[]; onClose: () => void }) {
  const plot = usePlot(zone.polygon)
  const inside = restaurants.filter((r) => isInsidePolygon(r.location, zone.polygon))
  return (
    <Window wide title="View Zone" note={`${zone.name}, ${zone.city}`} onClose={onClose}>
      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          ['Status', zone.isActive ? 'Active' : 'Inactive'],
          ['Corners', zone.polygon.length],
          ['Area', areaOf(zone.polygon)],
          ['Notes', zone.notes || '—'],
          ['Added', dateTime(zone.createdAt)],
          ['Last changed', dateTime(zone.updatedAt)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-sm font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <Plot plot={plot} label={`Drawing of ${zone.name}`}>
        <ZoneShape plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
        {inside.map((r) => (
          <RestaurantMark key={r.id} plot={plot} place={r.location} name={r.name} />
        ))}
      </Plot>
      <p className="text-sm text-slate-600">
        <span className="font-semibold text-slate-900">Restaurants inside ({inside.length}): </span>
        {inside.map((r) => r.name).join(', ') || 'none'}
      </p>
    </Window>
  )
}

function AllZones({ zones, restaurants, onClose }: { zones: ZoneDto[]; restaurants: OwnedRestaurantDto[]; onClose: () => void }) {
  const fitTo = useMemo(() => [...zones.flatMap((zone) => zone.polygon), ...restaurants.map((r) => r.location)], [zones, restaurants])
  const plot = usePlot(fitTo)
  const active = zones.filter((zone) => zone.isActive)
  const outside = restaurants.filter((r) => !active.some((zone) => isInsidePolygon(r.location, zone.polygon)))
  return (
    <div className="space-y-6">
      <div className={`${card} flex items-center gap-4 p-6`}>
        <button type="button" aria-label="Back to zones" onClick={onClose} className={`${plainButton} px-3`}>
          <ArrowLeft className="size-4" />
        </button>
        <div>
          <h2 className="text-lg font-bold text-slate-900">All Zones Map</h2>
          <p className="text-sm text-slate-500">Every delivery zone and approved restaurant in one drawing.</p>
        </div>
      </div>
      <div className={`${card} space-y-4 p-6`}>
        <Plot plot={plot} label="Drawing of all zones">
          {zones.map((zone) => (
            <ZoneShape key={zone.id} plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
          ))}
          {restaurants.map((r) => (
            <RestaurantMark key={r.id} plot={plot} place={r.location} name={r.name} />
          ))}
        </Plot>
        <Legend items={[['active', 'Active zone'], ['inactive', 'Zone that is switched off'], ['restaurant', 'Approved restaurant']]} />
        <p className="text-sm text-slate-600">
          {zones.length} zones, {active.length} active. {restaurants.length} approved restaurants
          {active.length > 0 && outside.length > 0 ? `, of which outside every active zone: ${outside.map((r) => r.name).join(', ')}` : ''}.
        </p>
      </div>
    </div>
  )
}
