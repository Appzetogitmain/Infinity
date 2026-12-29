import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { problemNames, quantityText, services, stageNames } from '@shared/contracts/laundry'
import { adminOrderSchema, adminOrdersSchema, type AdminList, type AdminOrder } from '@shared/contracts/laundry/admin'
import { rupees, words } from '../../../admin/kit'
import { ActionError, box, button, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, Toolbar, useAction, Window } from '../../../admin/look'
import { photoUrl } from '../../../shell/session'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { addressText, api, newId, stateNames, toneOf, when } from './api'

type Group = AdminList['group']
const groups: [Group, string][] = [['open', 'Open'], ['late', 'Late'], ['awaiting', 'Awaiting approval'], ['visits', 'Visits'], ['counter', 'Counter'], ['done', 'Completed'], ['cancelled', 'Cancelled'], ['all', 'All']]
const isGroup = (value: string | null): value is Group => groups.some(([id]) => id === value)
const PAGE = 50

/** Every order of every shop. The server searches, so an old order is found too. */
export function OrdersPage() {
  const [query, setQuery] = useSearchParams()
  const wanted = query.get('group')
  const group = isGroup(wanted) ? wanted : 'open'
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<string>()
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(typed.trim()); setPage(1) }, 400)
    return () => clearTimeout(timer)
  }, [typed])
  const path = `/orders?${new URLSearchParams({ group, page: String(page), search }).toString()}`
  const state = useLoad(useCallback(() => api(path, adminOrdersSchema), [path]))
  return (
    <div className="space-y-6">
      <PillTabs value={group} onChange={(value) => { setQuery({ group: value }); setPage(1) }} tabs={groups.map(([value, label]) => ({ value, label }))} />
      <Toolbar note="Opening an order is written to the activity log, because it shows addresses and phone numbers."><SearchBox label="Number, shop, name or phone" value={typed} onChange={setTyped} /></Toolbar>
      <LoadState {...state}>
        {({ rows, total }) => (
          <TableCard
            columns={['Order', 'Customer', 'Shop', 'Promised', 'Total', 'Status', 'Action']} isEmpty={!rows.length} empty="No orders found"
            footer={total > PAGE && (
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
                <span>{(page - 1) * PAGE + 1} to {Math.min(page * PAGE, total)} of {total.toLocaleString('en-IN')}</span>
                <span className="flex gap-2"><button type="button" disabled={page === 1} className={smallButton} onClick={() => setPage(page - 1)}>Previous</button><button type="button" disabled={page * PAGE >= total} className={smallButton} onClick={() => setPage(page + 1)}>Next</button></span>
              </div>
            )}
          >
            {rows.map((order) => (
              <tr key={order.id}>
                <Cell className="font-semibold whitespace-nowrap text-slate-900">#{order.number}<br /><span className="text-xs font-normal text-slate-500">{order.kind === 'visit' ? 'Visit' : order.origin === 'counter' ? 'Counter' : 'Pickup'}{order.isExpress ? ', express' : ''}</span></Cell>
                <Cell>{order.customer.name}<br /><span className="text-xs text-slate-500">{order.customer.phone}</span></Cell>
                <Cell>{order.shop.name}<br /><span className="text-xs text-slate-500">{order.title}</span></Cell><Cell>{when(order.dueAt)}</Cell>
                <Cell>{rupees(order.totalPaise)}{order.duePaise > 0 && <><br /><span className="text-xs text-amber-700">{rupees(order.duePaise)} due</span></>}</Cell>
                <Cell><Pill tone={toneOf(order)}>{order.isLate ? `Late, ${stateNames[order.status].toLowerCase()}` : stateNames[order.status]}</Pill></Cell>
                <Cell><button type="button" className={smallButton} onClick={() => setOpenId(order.id)}>View</button></Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      {openId && <OrderWindow key={openId} id={openId} onClose={() => setOpenId(undefined)} />}
    </div>
  )
}

export function OrderWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const state = useLoad(useCallback(() => api(`/orders/${id}`, adminOrderSchema), [id]))
  return (
    <Window title={state.data ? `Order #${state.data.number}` : 'Order'} note={state.data ? `${state.data.shop.name} · ${state.data.title}` : ''} onClose={onClose} wide>
      <LoadState {...state}>{(order) => <Details order={order} onChanged={state.setData} />}</LoadState>
    </Window>
  )
}

const Title = ({ children }: { children: string }) => <h3 className="text-base font-bold text-slate-900">{children}</h3>
const Line = ({ name, value }: { name: string; value: string }) => <div className="flex justify-between gap-4 py-1"><span className="text-slate-500">{name}</span><span className="text-right font-medium text-slate-900">{value}</span></div>
const holders = { customer: 'Customer', rider: 'Rider', shop: 'Shop' }

function Details({ order, onChanged }: { order: AdminOrder; onChanged: (order: AdminOrder) => void }) {
  const { bill, settled } = order
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2"><Pill tone={toneOf(order)}>{stateNames[order.status]}</Pill>{order.isLate && <Pill tone="red">Late</Pill>}{order.isExpress && <Pill tone="violet">Express</Pill>}{order.rewashOf && <Pill tone="amber">Free repeat of #{order.rewashOf}</Pill>}<span className="text-slate-500">Promised {when(order.dueAt)}{order.dueAt !== order.firstDueAt && `, first ${when(order.firstDueAt)}`}</span></div>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <Title>Customer</Title>
          <Line name="Name" value={order.customer.name} /><Line name="Phone" value={order.customer.phone} />{order.pickupAddress && <Line name={order.kind === 'visit' ? 'Visit at' : 'Pickup'} value={addressText(order.pickupAddress)} />}{order.returnAddress && <Line name="Return" value={addressText(order.returnAddress)} />}{order.note && <Line name="Note" value={order.note} />}
          <Line name="Shop" value={`${order.shop.name}, ${order.shop.phone}`} />
        </div>
        <div>
          <Title>Money</Title>
          <Line name="Service" value={rupees(bill.servicePaise)} /><Line name="Pickup, return, platform" value={[bill.pickupPaise, bill.returnPaise, bill.platformPaise].map(rupees).join(' + ')} />{bill.discountPaise > 0 && <Line name="Coupon" value={rupees(-bill.discountPaise)} />}{order.coveredPaise > 0 && <Line name="Paid by a plan" value={rupees(order.coveredPaise)} />}
          <Line name="Total" value={rupees(bill.totalPaise)} /><Line name="Paid, given back" value={`${rupees(order.paidPaise)}, ${rupees(order.refundPaise)}`} /><Line name="Still to pay" value={`${rupees(order.duePaise)} (${order.payBy === 'cash' ? 'cash' : 'in the app'})`} />
          <Line name="Shop, riders, Infinity" value={[settled.shopPaise, settled.ridersPaise, settled.platformPaise].map(rupees).join(' + ')} /><Line name="Commission in it" value={rupees(settled.commissionPaise)} />
        </div>
      </div>
      <div>
        <Title>Items</Title>
        <ul className="divide-y divide-slate-100">
          {order.items.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-3 py-2">
              <div><span className="font-medium text-slate-900">{item.name}</span>{item.tag && ` · tag ${item.tag}`}<br /><span className="text-xs text-slate-500">{services[item.service].name} · said {quantityText(item.declared, item.unit)}{item.accepted !== null && `, found ${quantityText(item.accepted, item.unit)}`} · {item.received} in, {item.packed} packed, {item.returned} back, {item.missing} missing{item.condition && ` · ${item.condition}`}{item.refusal && ` · ${item.refusal}`}</span>
                {item.photos.length > 0 && <span className="mt-1 flex gap-2">{item.photos.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt={item.name} className="size-14 rounded-lg object-cover" /></a>)}</span>}</div>
              <div className="text-right"><Pill tone={!item.isAccepted || item.missing ? 'red' : item.stage === 'packed' ? 'green' : 'blue'}>{item.isAccepted ? stageNames[item.stage] : 'Not accepted'}</Pill><br />{rupees(item.linePaise)}</div>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div><Title>Journeys</Title>{order.tasks.length ? order.tasks.map((task) => <Line key={task.id} name={`${task.leg === 'pickup' ? 'Pickup' : 'Return'} ${task.attempt}, ${task.by === 'counter' ? 'at the counter' : (task.rider?.name ?? 'no rider')}`} value={`${words(task.status)}${task.failReason ? `: ${task.failReason}` : ''}`} />) : <p className="text-slate-500">None.</p>}</div>
        <div><Title>Bags and handovers</Title>{order.bagList.map((bag) => <Line key={bag.code} name={`${bag.code}${bag.rack ? `, rack ${bag.rack}` : ''}`} value={bag.isMissing ? `Missing, last with ${holders[bag.holder].toLowerCase()}` : holders[bag.holder]} />)}{order.handovers.map((one, i) => <p key={i} className="py-0.5 text-xs text-slate-500">{when(one.at)}: {one.bagCodes.join(', ')} from {one.from} to {one.to} ({one.proof}){one.note && `, ${one.note}`}</p>)}</div>
      </div>
      {order.found.length > 0 && <div><Title>Found in the clothes</Title>{order.found.map((one) => <div key={one.at}><Line name={when(one.at)} value={one.name} />{one.photos.length > 0 && <span className="flex gap-2">{one.photos.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt={one.name} className="size-14 rounded-lg object-cover" /></a>)}</span>}</div>)}</div>}
      {order.quotes.length > 0 && <div><Title>Quotes</Title>{order.quotes.map((quote) => <Line key={quote.version} name={`Version ${quote.version}, ${when(quote.createdAt)}${quote.reason ? `: ${quote.reason}` : ''}`} value={`${rupees(quote.oldPaise)} to ${rupees(quote.totalPaise)}, ${words(quote.status).toLowerCase()}${quote.answer ? `: ${quote.answer}` : ''}`} />)}</div>}
      {order.claims.length > 0 && <div><Title>Complaints</Title>{order.claims.map((claim) => <Line key={claim.id} name={`${claim.number}, ${problemNames[claim.problem]}`} value={words(claim.status)} />)}</div>}
      <div><Title>History</Title>{order.events.map((event, i) => <p key={i} className="py-0.5 text-xs text-slate-600">{when(event.at)}: {stateNames[event.status]}{event.reason && `, ${event.reason}`}</p>)}</div>
      {order.bagList.some(({ holder }) => holder !== 'customer') && <Handover order={order} onChanged={onChanged} />}
    </div>
  )
}

/** For when the apps could not do it: a lost phone, a wrong number of codes, a bag that turned up. */
function Handover({ order, onChanged }: { order: AdminOrder; onChanged: (order: AdminOrder) => void }) {
  const { run, busy, error } = useAction()
  const [isOpen, setOpen] = useState(false)
  const [operation, setOperation] = useState(newId)
  const [codes, setCodes] = useState<string[]>([])
  const [to, setTo] = useState<'customer' | 'rider' | 'shop'>('shop')
  const [note, setNote] = useState('')
  if (!isOpen) return <button type="button" className={plainButton} onClick={() => setOpen(true)}>Confirm a handover by hand</button>
  const save = () =>
    run(async () => {
      onChanged(await api(`/orders/${order.id}/handover`, adminOrderSchema, { method: 'POST', body: { bagCodes: codes, note: note.trim(), operation, to } }))
      setOperation(newId())
      setCodes([])
      setNote('')
      setOpen(false)
    })
  return (
    <div className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="font-medium text-amber-900">Only after both sides have told you who has the bags. This moves them, and the order follows. It stays in the activity log with your name.</p>
      <div className="flex flex-wrap gap-3">{order.bagList.filter(({ holder }) => holder !== 'customer').map((bag) => <label key={bag.code} className="flex items-center gap-2"><input type="checkbox" checked={codes.includes(bag.code)} onChange={() => setCodes(codes.includes(bag.code) ? codes.filter((one) => one !== bag.code) : [...codes, bag.code])} />{bag.code} ({holders[bag.holder].toLowerCase()})</label>)}</div>
      <Field label="Who has them now?"><select value={to} onChange={(e) => setTo(e.target.value as 'shop')} className={box}><option value="shop">The shop</option><option value="rider">The rider</option><option value="customer">The customer</option></select></Field>
      <Field label="Who confirmed it, and how?"><textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={box} /></Field>
      <ActionError error={error} />
      <div className="flex gap-3"><button type="button" className={plainButton} onClick={() => setOpen(false)}>Close</button><button type="button" disabled={busy || !codes.length || note.trim().length < 10} className={button} onClick={() => void save()}>Confirm the handover</button></div>
    </div>
  )
}
