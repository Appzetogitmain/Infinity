import { useCallback, useEffect, useState } from 'react'
import { Pencil } from 'lucide-react'
import {
  homeServiceStateNames, hsHeatSchema, hsLiveSchema, hsServicesSchema, hsZonesSchema, type HsService, type HsZone, type HsZoneInput,
} from '@shared/contracts/home-services'
import {
  ActionError, AddButton, box, Cell, Field, IconButton, Panel, Pill, plainButton, SearchBox, smallControl, StatCards, Switch, TableCard, Toolbar, useAction, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees, save, when } from './api'
import { MapBox, type Dot } from './Map'

/* ---------- Zones ---------- */

const fetchZones = async () => {
  const [zones, services] = await Promise.all([api('/zones', hsZonesSchema), api('/services', hsServicesSchema)])
  return { services, zones }
}

export function ZonesPage() {
  const state = useLoad(fetchZones)
  return <LoadState {...state}>{(data) => <Zones {...data} reload={state.reload} />}</LoadState>
}

const emptyZone: HsZoneInput = {
  name: '', polygon: [], isActive: true, isComingSoon: false, isPaused: false, pausedMessage: '', cashEnabled: true, onlineEnabled: true, prices: {}, sortOrder: 0,
}

function Zones({ zones, services, reload }: { zones: HsZone[]; services: HsService[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<{ id?: string; form: HsZoneInput }>()
  const change = (patch: Partial<HsZoneInput>) => setOpen((now) => now && { ...now, form: { ...now.form, ...patch } })
  const store = (form: HsZoneInput, id?: string) =>
    run(async () => {
      await save('/zones', form, id)
      await reload()
      setOpen(undefined)
    })
  const form = open?.form

  return (
    <div className="space-y-6">
      <Toolbar note="Areas on the map where visits can be booked. While there is no active zone, the cities in the settings count.">
        <AddButton label="Add zone" onClick={() => setOpen({ form: emptyZone })} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      {zones.length > 0 && !open && <MapBox shapes={zones.map((z) => ({ id: z.id, name: z.name, polygon: z.polygon, tone: z.isActive ? '#0F766E' : '#94A3B8' }))} />}
      <TableCard columns={['Zone', 'State', 'Payment', 'Own prices', 'Active', { label: 'Actions', className: 'text-right' }]} isEmpty={!zones.length} empty="No zones yet">
        {zones.map(({ id, ...z }) => (
          <tr key={id} className="hover:bg-slate-50/80">
            <Cell className="font-medium text-slate-900">{z.name}</Cell>
            <Cell><Pill tone={z.isComingSoon ? 'amber' : z.isPaused ? 'red' : 'green'}>{z.isComingSoon ? 'Coming soon' : z.isPaused ? 'Paused' : 'Open'}</Pill></Cell>
            <Cell>{[z.cashEnabled && 'Cash', z.onlineEnabled && 'Online'].filter(Boolean).join(', ') || 'None'}</Cell>
            <Cell>{Object.keys(z.prices).length || '—'}</Cell>
            <Cell><Switch on={z.isActive} label={`${z.name} is active`} disabled={busy} onChange={(isActive) => void store({ ...z, isActive }, id)} /></Cell>
            <Cell><div className="flex justify-end"><IconButton icon={Pencil} label={`Edit ${z.name}`} onClick={() => setOpen({ id, form: z })} /></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && form && (
        <Window title={open.id ? 'Edit zone' : 'Add zone'} onClose={() => setOpen(undefined)} onSubmit={() => void store(form, open.id)} isBlocked={busy || form.polygon.length < 3} wide>
          <Field label="Name">
            <input className={box} required maxLength={80} value={form.name} onChange={(e) => change({ name: e.target.value })} />
          </Field>
          <div>
            <p className="mb-2 text-sm text-slate-600">Click on the map for each corner of the zone, one after the other around its edge. {form.polygon.length} corners.</p>
            <MapBox
              keep
              shapes={[{ id: 'new', name: '', polygon: form.polygon, tone: '#0F766E' }]}
              dots={form.polygon.map((p, i): Dot => ({ ...p, id: String(i), label: `Corner ${i + 1}`, tone: 'pick' }))}
              onTap={(point) => setOpen((now) => now && { ...now, form: { ...now.form, polygon: [...now.form.polygon, point] } })}
            />
            <div className="mt-2 flex gap-3">
              <button type="button" className={plainButton} disabled={!form.polygon.length} onClick={() => change({ polygon: form.polygon.slice(0, -1) })}>Remove last corner</button>
              <button type="button" className={plainButton} disabled={!form.polygon.length} onClick={() => change({ polygon: [] })}>Start again</button>
            </div>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            {([['cashEnabled', 'Cash after the work'], ['onlineEnabled', 'Online payment'], ['isComingSoon', 'Coming soon: shown, but nothing can be booked'], ['isPaused', 'Pause bookings for now']] as const).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input type="checkbox" checked={form[key]} onChange={(e) => change({ [key]: e.target.checked })} /> {label}
              </label>
            ))}
          </div>
          {form.isPaused && (
            <Field label="What customers read while it is paused">
              <input className={box} maxLength={200} value={form.pausedMessage} onChange={(e) => change({ pausedMessage: e.target.value })} />
            </Field>
          )}
          <Prices prices={form.prices} services={services} onChange={(prices) => change({ prices })} />
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}

/** Only what differs from the normal price is kept. */
function Prices({ prices, services, onChange }: { prices: Record<string, number>; services: HsService[]; onChange: (prices: Record<string, number>) => void }) {
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const rows = services.flatMap((s) => [
    ...(s.pricePaise ? [{ key: s.id, name: s.name, normal: s.pricePaise }] : []),
    ...s.details.options.map((o) => ({ key: `${s.id}:${o.id}`, name: `${s.name}: ${o.title}`, normal: o.pricePaise })),
  ])
  const shown = rows.filter((r) => (wanted ? r.name.toLowerCase().includes(wanted) : r.key in prices)).slice(0, 40)
  const change = (key: string, text: string) => {
    const { [key]: _old, ...rest } = prices
    void _old
    onChange(text === '' ? rest : { ...rest, [key]: Math.round(Number(text) * 100) })
  }
  return (
    <Panel title="Prices in this zone" note="Search a service and give its price here. Empty means the normal price.">
      <SearchBox label="Search services" value={query} onChange={setQuery} />
      <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
        {shown.map(({ key, name, normal }) => (
          <label key={key} className="flex items-center justify-between gap-4 text-sm">
            <span>{name} <span className="text-slate-500">(normal {rupees(normal)})</span></span>
            <input className={`${smallControl} w-28`} type="number" min={0} step="0.01" aria-label={`Price of ${name}`} value={key in prices ? (prices[key] ?? 0) / 100 : ''} onChange={(e) => change(key, e.target.value)} />
          </label>
        ))}
        {!shown.length && <p className="text-sm text-slate-500">{wanted ? 'No service matches.' : 'All prices are the normal ones.'}</p>}
      </div>
    </Panel>
  )
}

/* ---------- Heatmap ---------- */

export function HeatmapPage() {
  const [days, setDays] = useState(30)
  const fetchHeat = useCallback(async () => {
    const [spots, zones] = await Promise.all([api(`/heat?days=${days}`, hsHeatSchema), api('/zones', hsZonesSchema)])
    return { spots, zones }
  }, [days])
  const state = useLoad(fetchHeat)
  const names = { done: 'Finished', lost: 'Cancelled', open: 'Open' }
  return (
    <div className="space-y-6">
      <Toolbar note="Where customers ask for visits. A crowded place without professionals needs more of them.">
        <select aria-label="Time" className={smallControl} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 90, 365].map((n) => <option key={n} value={n}>Last {n} days</option>)}
        </select>
      </Toolbar>
      <LoadState {...state}>
        {({ spots, zones }) => (
          <>
            <StatCards stats={(['open', 'done', 'lost'] as const).map((kind) => ({ label: `${names[kind]} bookings`, value: spots.filter((s) => s.kind === kind).length, tone: kind === 'open' ? 'red' : kind === 'done' ? 'green' : 'violet' }))} />
            <MapBox
              shapes={zones.map((z) => ({ id: z.id, name: z.name, polygon: z.polygon }))}
              dots={spots.map((s, i): Dot => ({ ...s.location, id: String(i), label: names[s.kind], tone: s.kind === 'open' ? 'heat' : s.kind }))}
            />
          </>
        )}
      </LoadState>
    </div>
  )
}

/* ---------- Live tracking ---------- */

const fetchLive = () => api('/live', hsLiveSchema)

export function LivePage() {
  const state = useLoad(fetchLive)
  const { reload } = state
  useEffect(() => {
    const timer = setInterval(() => void reload(), 15_000)
    return () => clearInterval(timer)
  }, [reload])
  return (
    <LoadState {...state}>
      {({ professionals, jobs }) => (
        <div className="space-y-6">
          <Toolbar note="Green: a professional who is online. Grey: offline. Orange: a visit that is going on. It refreshes every 15 seconds; a phone sends its place only while its app is open and on the way." />
          <MapBox
            keep
            dots={[
              ...professionals.map((p): Dot => ({ ...p.location, id: p.id, label: `${p.name}, seen ${when(p.seenAt)}`, tone: p.isOnline ? 'online' : 'offline' })),
              ...jobs.map((j): Dot => ({ ...j.location, id: j.id, label: `${j.customer}: ${homeServiceStateNames[j.status]}`, tone: 'job' })),
            ]}
          />
          <TableCard columns={['Visit', 'Customer', 'Professional', 'Status']} isEmpty={!jobs.length} empty="No visit is going on">
            {jobs.map((j) => (
              <tr key={j.id}>
                <Cell className="whitespace-nowrap">{when(j.scheduledAt)}</Cell>
                <Cell>{j.customer}</Cell>
                <Cell>{j.professional || '—'}</Cell>
                <Cell><Pill tone="blue">{homeServiceStateNames[j.status]}</Pill></Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}
