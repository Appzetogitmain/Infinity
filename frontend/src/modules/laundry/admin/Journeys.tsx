import { useCallback, useState } from 'react'
import { z } from 'zod'
import { adminTaskSchema, freeDriverSchema, type AdminTask } from '@shared/contracts/laundry/admin'
import { rupees, words } from '../../../admin/kit'
import { ActionError, box, Cell, Field, Pill, PillTabs, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'
import { OrderWindow } from './Orders'

const listSchema = z.array(adminTaskSchema)
const fetchTasks = () => api('/tasks', listSchema)
type Tab = 'all' | 'open' | 'moving' | 'back'
const fits: Record<Tab, (task: AdminTask) => boolean> = { all: () => true, back: (task) => task.failReason !== '', moving: ({ status }) => ['assigned', 'arrived', 'carrying'].includes(status), open: ({ status }) => status === 'open' }
const names: Record<Tab, string> = { all: 'All', back: 'Could not deliver', moving: 'With a rider', open: 'No rider yet' }

/** Journeys that run now: collections, returns, and bags that could not be delivered. */
export function JourneysPage() {
  const state = useLoad(fetchTasks)
  return <LoadState {...state}>{(tasks) => <List tasks={tasks} onChanged={state.setData} />}</LoadState>
}

function List({ tasks, onChanged }: { tasks: AdminTask[]; onChanged: (tasks: AdminTask[]) => void }) {
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [giving, setGiving] = useState<AdminTask>()
  const [orderId, setOrderId] = useState<string>()
  const { run, busy, error } = useAction()
  const [now] = useState(() => Date.now())
  const query = search.trim().toLowerCase()
  const rows = tasks.filter((task) => fits[tab](task) && `${task.number} ${task.shopName} ${task.city} ${task.rider?.name ?? ''} ${task.rider?.phone ?? ''}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={(['all', 'open', 'moving', 'back'] as const).map((value) => ({ value, label: names[value], count: tasks.filter(fits[value]).length }))} />
      <Toolbar note="Captains are asked 45 minutes before the time. A captain who carries bags is never replaced here: open the order and confirm the handover first."><SearchBox label="Order, shop, city or rider" value={search} onChange={setSearch} /></Toolbar>
      <ActionError error={error} />
      <TableCard columns={['Order', 'Journey', 'Shop', 'Time', 'Rider', 'Bags', 'Cash', 'Status', 'Action']} isEmpty={!rows.length} empty="No journeys right now" footer={pager}>
        {shown.map((task) => {
          const isLate = task.status === 'open' && Date.parse(task.windowAt) < now
          return (
            <tr key={task.id}>
              <Cell><button type="button" className="font-semibold text-blue-600" onClick={() => setOrderId(task.orderId)}>#{task.number}</button></Cell>
              <Cell>{task.leg === 'pickup' ? 'Pickup' : task.isUnprocessed ? 'Return, not cleaned' : 'Return'}{task.attempt > 1 && ` (attempt ${task.attempt})`}<br /><span className="text-xs text-slate-500">{task.by === 'infinity' ? `Infinity, ${rupees(task.payPaise)}` : task.by === 'own' ? 'Own people of the shop' : 'At the counter'}</span></Cell>
              <Cell>{task.shopName}<br /><span className="text-xs text-slate-500">{task.city}</span></Cell><Cell className="whitespace-nowrap">{when(task.windowAt)}</Cell>
              <Cell>{task.rider ? <>{task.rider.name}<br /><span className="text-xs text-slate-500">{task.rider.phone}</span></> : '-'}</Cell><Cell>{task.bagCodes.join(', ') || '-'}</Cell><Cell>{task.cashPaise ? rupees(task.cashPaise) : '-'}</Cell>
              <Cell><Pill tone={task.failReason || isLate ? 'red' : task.status === 'open' ? 'amber' : 'blue'}>{task.failReason ? 'Bags go back' : isLate ? 'Late, no rider' : words(task.status)}</Pill>{task.failReason && <><br /><span className="text-xs text-rose-700">{task.failReason}</span></>}</Cell>
              <Cell>
                {task.by === 'infinity' && task.status !== 'carrying' && (
                  <span className="flex gap-2"><button type="button" className={smallButton} onClick={() => setGiving(task)}>{task.rider ? 'Change rider' : 'Choose rider'}</button>
                    {task.status === 'open' && <button type="button" disabled={busy} className={smallButton} onClick={() => void run(async () => onChanged(await api(`/tasks/${task.id}/ask`, listSchema, { method: 'POST' })))}>Ask again</button>}</span>
                )}
              </Cell>
            </tr>
          )
        })}
      </TableCard>
      {giving && <GiveWindow task={giving} onClose={() => setGiving(undefined)} onDone={(next) => { onChanged(next); setGiving(undefined) }} />}
      {orderId && <OrderWindow id={orderId} key={orderId} onClose={() => setOrderId(undefined)} />}
    </div>
  )
}

function GiveWindow({ task, onClose, onDone }: { task: AdminTask; onClose: () => void; onDone: (tasks: AdminTask[]) => void }) {
  const state = useLoad(useCallback(() => api(`/tasks/${task.id}/drivers`, z.array(freeDriverSchema)), [task.id]))
  const { run, busy, error } = useAction()
  const [driverId, setDriverId] = useState('')
  const [note, setNote] = useState('')
  const save = () => run(async () => onDone(await api(`/tasks/${task.id}/assign`, listSchema, { method: 'POST', body: { driverId, note: note.trim() } })))
  return (
    <Window title={`Rider for #${task.number}`} note={`${task.leg === 'pickup' ? 'Pickup' : 'Return'}, ${when(task.windowAt)}`} onClose={onClose} onSubmit={() => void save()} submit="Give the journey" isBlocked={busy || !driverId || note.trim().length < 3}>
      <LoadState {...state}>
        {(drivers) => drivers.length ? (
          <ul className="space-y-2">{drivers.map((driver) => <li key={driver.id}><label className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3"><input type="radio" name="driver" disabled={driver.journeys > 0} checked={driverId === driver.id} onChange={() => setDriverId(driver.id)} /><span className="flex-1"><span className="font-semibold text-slate-900">{driver.name}</span> {driver.phone}<br /><span className="text-xs text-slate-500">{driver.vehicle}, {driver.distanceKm} km away{driver.journeys > 0 && ', has a journey now'}</span></span></label></li>)}</ul>
        ) : <p className="text-slate-500">No captain with laundry switched on is online and near. Call the shop or change the time.</p>}
      </LoadState>
      <Field label="Why do you choose the rider?" note="It stays in the activity log."><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className={box} /></Field>
      <ActionError error={error} />
    </Window>
  )
}
