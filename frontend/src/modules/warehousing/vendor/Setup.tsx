import { useCallback, useState } from 'react'
import { z } from 'zod'
import { Pencil, Printer } from 'lucide-react'
import {
  binSchema, binsInputSchema, can, goodsNames, roleNames, staffInputSchema, staffSchema, storableGoods, warehouseInputSchema, warehouseSchema, zoneInputSchema, zoneSchema, type StaffDto, type WarehouseDto, type ZoneDto,
} from '@shared/contracts/warehousing'
import { ActionError, AddButton, box, button, Field, IconButton, Panel, Pill, PillTabs, plainButton, smallButton, Switch, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { AskWindow, inForm, kilos, List, pickFields, rupees, TextFields, toPaise, Two, warehouseFields } from '../parts'
import { partnerApi, post, useWarehouseApi } from './api'
import { read } from './forms'
import { printLabels } from './labels'

/** The building: its details, zones, bins with labels, and who works there. */

export type WarehouseProps = { warehouse: WarehouseDto }

/** Registers a warehouse, or changes one. */
export function WarehouseForm({ warehouse, phone, onSaved }: { warehouse?: WarehouseDto; phone: string; onSaved: (id: string) => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState(() => pickFields(warehouse ?? { phone }, warehouseFields))
  const [isSaved, setSaved] = useState(false)
  const isLocked = warehouse !== undefined && !can(warehouse.role, 'own')
  const save = () => run(async () => {
    setSaved(false)
    const { id } = await partnerApi(warehouse ? `/warehouses/${warehouse.id}` : '/warehouses', warehouseSchema, { method: warehouse ? 'PUT' : 'POST', body: read(warehouseInputSchema, values) })
    setSaved(true)
    await onSaved(id)
  })
  return (
    <Panel title={warehouse ? 'Warehouse details' : 'Add your warehouse'} note={warehouse ? 'Sellers see this when they look for space.' : 'An admin checks it before sellers can find it. You can prepare zones, bins and staff meanwhile.'}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <TextFields fields={warehouseFields} values={values} onChange={setValues} />
        <ActionError error={error} />
        <div className="flex items-center gap-4">
          <button type="submit" className={button} disabled={busy || isLocked}>{busy ? 'Saving…' : 'Save'}</button>
          {isSaved && <p role="status" className="text-sm text-emerald-700">Saved.</p>}
        </div>
      </form>
    </Panel>
  )
}

/* ---------- Zones and bins ---------- */

export function PlacesPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const zones = useLoad(useCallback(() => api('/zones', z.array(zoneSchema)), [api]))
  const bins = useLoad(useCallback(() => api('/bins', z.array(binSchema)), [api]))
  const [tab, setTab] = useState<'zones' | 'bins'>('zones')
  const [zone, setZone] = useState<ZoneDto | 'new'>()
  const [isAdding, setAdding] = useState(false)
  const { run, busy, error } = useAction()
  const mayChange = can(warehouse.role, 'manage')
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'zones', label: 'Zones' }, { value: 'bins', label: 'Bins', count: bins.data?.length }]} />
      <ActionError error={error} />
      {tab === 'zones' ? (
        <LoadState {...zones}>
          {(rows) => (
            <List
              rows={rows} empty="Add the first zone" words={(row) => `${row.code} ${row.name}`} note="A zone is a part of the building with its own rate and kinds of goods. Sellers rent its pallet places." tools={mayChange && <AddButton label="Add zone" onClick={() => setZone('new')} />}
              columns={['Zone', 'Accepts', 'Pallet places', 'Rate a day', 'Bins', '']}
              cells={(row) => [
                <Two top={row.code} bottom={row.name} />, row.goods.map((type) => goodsNames[type]).join(', '), <Two top={row.units} bottom={`${row.unitsFree} free`} />, rupees(row.ratePaise), row.bins,
                <div className="flex items-center gap-2">{!row.isActive && <Pill>Closed</Pill>}{mayChange && <IconButton icon={Pencil} label={`Change zone ${row.code}`} onClick={() => setZone(row)} />}</div>,
              ]}
            />
          )}
        </LoadState>
      ) : (
        <LoadState {...bins}>
          {(rows) => (
            <List
              rows={rows} label="Bin" empty="Add the bins of the first rack" words={(row) => `${row.code} ${row.zoneCode}`} note="Print the labels and stick them on the bins. A scanner reads the code on them."
              tools={<><button type="button" className={plainButton} disabled={!rows.length} onClick={() => printLabels(rows.filter(({ isActive }) => isActive).map(({ code, zoneCode }) => ({ code, lines: [`Zone ${zoneCode}`, warehouse.name] })))}><Printer className="size-4" /> Print labels</button>{mayChange && <AddButton label="Add bins" onClick={() => setAdding(true)} />}</>}
              columns={['Bin', 'Zone', 'Items', 'Weight', 'Open', '']}
              cells={(row) => [
                <b>{row.code}</b>, row.zoneCode, row.items, <Two top={kilos(row.grams)} bottom={row.maxGrams ? `at most ${kilos(row.maxGrams)}` : 'no limit'} />,
                <Switch label={`Bin ${row.code} is open`} on={row.isActive} disabled={busy || !mayChange} onChange={(isActive) => void run(async () => bins.setData(await api(`/bins/${row.id}/active`, z.array(binSchema), { method: 'PUT', body: { isActive } })))} />,
                <IconButton icon={Printer} label={`Print the label of ${row.code}`} tone="grey" onClick={() => printLabels([{ code: row.code, lines: [`Zone ${row.zoneCode}`, warehouse.name] }])} />,
              ]}
            />
          )}
        </LoadState>
      )}
      {zone && <ZoneWindow warehouse={warehouse} zone={zone === 'new' ? undefined : zone} onClose={() => setZone(undefined)} onSaved={zones.setData} />}
      {isAdding && <BinsWindow warehouse={warehouse} zones={zones.data ?? []} onClose={() => setAdding(false)} onSaved={async () => { await Promise.all([bins.reload(), zones.reload()]) }} />}
    </div>
  )
}

function ZoneWindow({ warehouse, zone, onClose, onSaved }: WarehouseProps & { zone?: ZoneDto; onClose: () => void; onSaved: (zones: ZoneDto[]) => void }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({ code: zone?.code ?? '', name: zone?.name ?? '', units: String(zone?.units ?? 10), rate: zone ? inForm(zone.ratePaise) : '', goods: zone?.goods ?? [], isActive: zone?.isActive ?? true })
  const set = (change: Partial<typeof values>) => setValues((now) => ({ ...now, ...change }))
  const save = async () => {
    const isDone = await run(async () => {
      const { rate, units, ...rest } = values
      onSaved(await api(zone ? `/zones/${zone.id}` : '/zones', z.array(zoneSchema), { method: zone ? 'PUT' : 'POST', body: read(zoneInputSchema, { ...rest, units: Number(units), ratePaise: toPaise(rate) }) }))
    })
    if (isDone) onClose()
  }
  return (
    <Window title={zone ? `Zone ${zone.code}` : 'Add zone'} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" note="Such as A or COLD."><input className={box} value={values.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Name"><input className={box} value={values.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Pallet places"><input type="number" min={1} className={box} value={values.units} onChange={(e) => set({ units: e.target.value })} /></Field>
        <Field label="Rate for one place and day, in ₹"><input type="number" min={0} step="0.01" className={box} value={values.rate} onChange={(e) => set({ rate: e.target.value })} /></Field>
      </div>
      <fieldset>
        <legend className="mb-2 font-medium text-slate-700">Goods this zone accepts</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {storableGoods.map((type) => (
            <label key={type} className="flex items-center gap-2"><input type="checkbox" checked={values.goods.includes(type)} onChange={(e) => set({ goods: e.target.checked ? [...values.goods, type] : values.goods.filter((one) => one !== type) })} /> {goodsNames[type]}</label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center justify-between">Offered to sellers <Switch label="Offered to sellers" on={values.isActive} onChange={(isActive) => set({ isActive })} /></div>
      <ActionError error={error} />
    </Window>
  )
}

function BinsWindow({ warehouse, zones, onClose, onSaved }: WarehouseProps & { zones: ZoneDto[]; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [zoneId, setZone] = useState(zones[0]?.id ?? '')
  const [rack, setRack] = useState('')
  const [levels, setLevels] = useState('3')
  const [places, setPlaces] = useState('5')
  const [kg, setKg] = useState('0')
  if (!zones.length) return <Window title="Add bins" onClose={onClose}><p className="text-slate-600">Add a zone first.</p></Window>
  const save = async () => {
    const values = { zoneId, rack, levels: Number(levels), places: Number(places), maxGrams: Math.round(Number(kg) * 1000) }
    if (await run(async () => { await api('/bins', z.array(binSchema), post(read(binsInputSchema, values))); await onSaved() })) onClose()
  }
  return (
    <Window title="Add bins" note="Makes all bins of one rack at once." onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : `Add ${Number(levels) * Number(places) || 0} bins`} isBlocked={busy}>
      <Field label="Zone"><select className={box} value={zoneId} onChange={(e) => setZone(e.target.value)}>{zones.map((one) => <option key={one.id} value={one.id}>{one.code}, {one.name}</option>)}</select></Field>
      <Field label="Rack" note={`The bins are called ${rack || 'A'}-01-1 to ${rack || 'A'}-${levels.padStart(2, '0')}-${places}.`}><input className={box} value={rack} onChange={(e) => setRack(e.target.value.toUpperCase())} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Levels"><input type="number" min={1} max={20} className={box} value={levels} onChange={(e) => setLevels(e.target.value)} /></Field>
        <Field label="Places in a level"><input type="number" min={1} max={50} className={box} value={places} onChange={(e) => setPlaces(e.target.value)} /></Field>
        <Field label="Most weight, kg" note="0: no limit"><input type="number" min={0} className={box} value={kg} onChange={(e) => setKg(e.target.value)} /></Field>
      </div>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Staff ---------- */

export function StaffPage({ warehouse }: WarehouseProps) {
  const api = useWarehouseApi(warehouse.id)
  const state = useLoad(useCallback(() => api('/staff', z.array(staffSchema)), [api]))
  const [isAdding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<StaffDto>()
  return (
    <LoadState {...state}>
      {(rows) => (
        <>
          <List
            rows={rows} label="Name or phone" empty="Nobody yet" words={(row) => `${row.name} ${row.phone}`} columns={['Person', 'Role', 'Status', '']} tools={<AddButton label="Add person" onClick={() => setAdding(true)} />}
            note="They log in to the Infinity Vendor app with this phone and accept the invitation. A picker cannot change stock numbers or see contracts."
            cells={(row) => [<Two top={row.name} bottom={`+91 ${row.phone}`} />, roleNames[row.role], <Pill tone={row.status === 'active' ? 'green' : 'amber'}>{row.status === 'active' ? 'Active' : 'Invited'}</Pill>, <button type="button" className={smallButton} onClick={() => setRemoving(row)}>Remove</button>]}
          />
          {isAdding && <StaffWindow warehouse={warehouse} onClose={() => setAdding(false)} onSaved={state.reload} />}
          {removing && <AskWindow title={`Remove ${removing.name}`} note="They can no longer open this warehouse. What they did stays in the history." submit="Remove" asks={false} onClose={() => setRemoving(undefined)} onSend={async () => state.setData(await api(`/staff/${removing.id}/remove`, z.array(staffSchema), post()))} />}
        </>
      )}
    </LoadState>
  )
}
function StaffWindow({ warehouse, onClose, onSaved }: WarehouseProps & { onClose: () => void; onSaved: () => Promise<unknown> }) {
  const api = useWarehouseApi(warehouse.id)
  const { run, busy, error } = useAction()
  const [values, setValues] = useState({ name: '', phone: '', role: 'picker' as StaffDto['role'] })
  const save = async () => {
    if (await run(async () => { await api('/staff', staffSchema, post(read(staffInputSchema, values))); await onSaved() })) onClose()
  }
  return (
    <Window title="Add person" onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Invite'} isBlocked={busy}>
      <Field label="Name"><input className={box} value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} /></Field>
      <Field label="Phone"><input inputMode="numeric" className={box} value={values.phone} onChange={(e) => setValues({ ...values, phone: e.target.value })} /></Field>
      <Field label="Role"><select className={box} value={values.role} onChange={(e) => setValues({ ...values, role: e.target.value as StaffDto['role'] })}>{staffSchema.shape.role.options.map((role) => <option key={role} value={role}>{roleNames[role]}</option>)}</select></Field>
      <ActionError error={error} />
    </Window>
  )
}
