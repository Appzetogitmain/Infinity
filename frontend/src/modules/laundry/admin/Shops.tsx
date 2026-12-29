import { useState } from 'react'
import { z } from 'zod'
import { services, type ServiceId } from '@shared/contracts/laundry'
import { adminShopSchema, type AdminShop } from '@shared/contracts/laundry/admin'
import { inForm, rupees, toBps, words } from '../../../admin/kit'
import { ActionError, box, button, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { photoUrl } from '../../../shell/session'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, mapLink, when } from './api'

const listSchema = z.array(adminShopSchema)
const fetchShops = () => api('/shops', listSchema)
type Tab = 'all' | 'waiting' | 'approved' | 'rejected' | 'suspended'
const tones: Record<AdminShop['approvalStatus'], Tone> = { approved: 'green', draft: 'grey', pending: 'amber', rejected: 'red', suspended: 'red' }
/** A new shop, or an approved one that asks for one more service. */
const isWaiting = (shop: AdminShop) => shop.approvalStatus === 'pending' || (shop.approvalStatus === 'approved' && shop.services.some(({ approvalStatus, isOn }) => isOn && approvalStatus === 'pending'))

export const ShopsPage = () => <Shops start="all" />
export const ShopRequestsPage = () => <Shops start="waiting" />

function Shops({ start }: { start: Tab }) {
  const state = useLoad(fetchShops)
  return <LoadState {...state}>{(shops) => <List shops={shops} start={start} onChanged={(shop) => state.setData(shops.map((one) => (one.id === shop.id ? shop : one)))} />}</LoadState>
}

function List({ shops, start, onChanged }: { shops: AdminShop[]; start: Tab; onChanged: (shop: AdminShop) => void }) {
  const [tab, setTab] = useState<Tab>(start)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const fits = (shop: AdminShop, one: Tab) => one === 'all' || (one === 'waiting' ? isWaiting(shop) : shop.approvalStatus === one)
  const query = search.trim().toLowerCase()
  const rows = shops.filter((shop) => fits(shop, tab) && `${shop.name} ${shop.ownerName} ${shop.phone} ${shop.city}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = shops.find(({ id }) => id === openId)
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={(['all', 'waiting', 'approved', 'rejected', 'suspended'] as const).map((value) => ({ value, label: words(value), count: shops.filter((shop) => fits(shop, value)).length }))} />
      <Toolbar note="Shops that were set up in the Vendor app. Customers see a shop once it is approved, and only the services that are approved."><SearchBox label="Search by shop, owner, phone or city" value={search} onChange={setSearch} /></Toolbar>
      <TableCard columns={['Shop', 'Owner', 'City', 'Services', 'Open orders', 'Rating', 'Status', 'Action']} isEmpty={!rows.length} empty="No shops found" footer={pager}>
        {shown.map((shop) => (
          <tr key={shop.id}>
            <Cell><div className="flex items-center gap-3"><Thumb src={shop.photos[0] ?? ''} name={shop.name} /><span className="font-semibold text-slate-900">{shop.name}</span></div></Cell>
            <Cell>{shop.ownerName}<br /><span className="text-xs text-slate-500">{shop.phone}</span></Cell>
            <Cell>{[shop.area, shop.city].filter(Boolean).join(', ')}</Cell>
            <Cell>{shop.services.filter(({ isOn }) => isOn).length}{shop.services.some(({ approvalStatus, isOn }) => isOn && approvalStatus === 'pending') && <><br /><span className="text-xs text-amber-700">Some wait</span></>}</Cell>
            <Cell>{shop.openOrders}</Cell>
            <Cell>{shop.ratingCount ? `${shop.rating.toFixed(1)} (${shop.ratingCount})` : 'New'}</Cell>
            <Cell><Pill tone={tones[shop.approvalStatus]}>{words(shop.approvalStatus)}</Pill>{shop.approvalStatus === 'approved' && !shop.isActive && <><br /><span className="text-xs text-slate-500">Takes no orders</span></>}</Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(shop.id)}>{isWaiting(shop) ? 'Check' : 'View'}</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Details key={open.id} shop={open} onClose={() => setOpenId(undefined)} onChanged={onChanged} />}
    </div>
  )
}

const drivers = { counter: 'Counter only', infinity: 'Infinity riders', own: 'Own people' }
function Details({ shop, onClose, onChanged }: { shop: AdminShop; onClose: () => void; onChanged: (shop: AdminShop) => void }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const send = (path: string, body: object) => run(async () => { onChanged(await api(`/shops/${shop.id}${path}`, adminShopSchema, { method: 'POST', body })); setReason('') })
  const answer = (what: 'approve' | 'reject' | 'suspend' | 'restore') => void send('/answer', { answer: what, reason: reason.trim() })
  const facts: [string, React.ReactNode][] = [
    ['Owner', `${shop.ownerName}, ${shop.phone}`], ['Address', <>{[shop.addressLine, shop.area, shop.city, shop.state, shop.pincode].filter(Boolean).join(', ')} <a className="font-medium text-blue-600" href={mapLink(shop.location)} target="_blank" rel="noreferrer">Map</a></>],
    ['Hours', `${shop.openTime} to ${shop.closeTime}, ${shop.radiusKm} km around`], ['Pickup and return', `${drivers[shop.pickupBy]} (${rupees(shop.pickupPaise)}), ${drivers[shop.returnBy]} (${rupees(shop.returnPaise)})`], ['Self-drop', shop.takesSelfDrop ? 'Yes' : 'No'], ['Cash', shop.takesCash ? 'Yes' : 'No'],
    ['Smallest order', shop.minimumPaise ? rupees(shop.minimumPaise) : 'Any'], ['Express', shop.expressHours ? `${shop.expressHours} hours, + ${inForm(shop.expressBps)}%` : 'No'], ['Damage rules', shop.damagePolicy || 'Not written'], ['Papers of the sign-up', shop.signup ? words(shop.signup.status) : 'None were sent'], ['Sent', shop.requestedAt ? when(shop.requestedAt) : '-'],
  ]
  const needsReason = reason.trim().length < 3
  return (
    <Window title={shop.name} note={`${words(shop.approvalStatus)} · ${shop.openOrders} open orders`} onClose={onClose} wide>
      {shop.photos.length > 0 && <div className="flex flex-wrap gap-2">{shop.photos.map((path) => <img key={path} src={photoUrl(path)} alt="" className="h-24 rounded-xl object-cover" />)}</div>}
      {shop.about && <p>{shop.about}</p>}
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{facts.map(([name, value]) => <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="font-medium text-slate-900">{value}</dd></div>)}</dl>
      {shop.missing.length > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">Still missing: {shop.missing.join(' ')}</p>}
      {shop.rejectionReason && <p className="text-rose-700">{shop.rejectionReason}</p>}
      <h3 className="text-base font-bold text-slate-900">Services</h3>
      <ul className="divide-y divide-slate-100">{shop.services.map((one) => <ServiceLine key={one.service} one={one} busy={busy} isNew={shop.approvalStatus === 'pending'} onAnswer={(body) => send(`/services/${one.service}`, body)} />)}</ul>
      <ActionError error={error} />
      <Field label="Reason" note="The owner reads it. It is needed to send back or to stop a shop."><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} /></Field>
      <div className="flex flex-wrap gap-3">
        {(shop.approvalStatus === 'pending' || shop.approvalStatus === 'rejected') && <button type="button" disabled={busy || shop.missing.length > 0} className={button} onClick={() => answer('approve')}>Approve the shop, its services and papers</button>}
        {shop.approvalStatus === 'pending' && <button type="button" disabled={busy || needsReason} className={plainButton} onClick={() => answer('reject')}>Send back</button>}
        {shop.approvalStatus === 'approved' && <button type="button" disabled={busy || needsReason} className={plainButton} onClick={() => answer('suspend')}>Stop new orders</button>}
        {shop.approvalStatus === 'suspended' && <button type="button" disabled={busy} className={button} onClick={() => answer('restore')}>Allow orders again</button>}
      </div>
      {shop.approvalStatus === 'approved' && shop.openOrders > 0 && <p className="text-xs text-slate-500">Stopping a shop takes no order away from it. Look at its {shop.openOrders} open orders and make sure every bag comes back.</p>}
    </Window>
  )
}

function ServiceLine({ one, busy, isNew, onAnswer }: { one: AdminShop['services'][number]; busy: boolean; isNew: boolean; onAnswer: (body: object) => Promise<boolean> }) {
  const [commission, setCommission] = useState(one.commissionBps === null ? '' : inForm(one.commissionBps))
  const [reason, setReason] = useState('')
  const commissionBps = commission.trim() === '' ? null : toBps(commission)
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div><p className="font-semibold text-slate-900">{services[one.service as ServiceId].name}</p><p className="text-xs text-slate-500">{[one.isOn ? 'On' : 'Off', one.places.map((place) => (place === 'shop' ? 'in the shop' : 'at the customer')).join(' and '), `${one.hours} h`, `${one.rates} prices`].filter(Boolean).join(' · ')}</p>{one.rejectionReason && <p className="text-xs text-rose-700">{one.rejectionReason}</p>}</div>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={one.approvalStatus === 'approved' ? 'green' : one.approvalStatus === 'pending' ? 'amber' : 'red'}>{words(one.approvalStatus)}</Pill>
        <input type="number" min={0} max={100} step={0.01} aria-label={`Commission of ${services[one.service].name} in percent`} placeholder="Usual %" value={commission} onChange={(e) => setCommission(e.target.value)} className="h-9 w-24 rounded-lg border border-slate-300 px-2 text-xs" />
        {one.approvalStatus !== 'approved' && !isNew && <button type="button" disabled={busy} className={smallButton} onClick={() => void onAnswer({ commissionBps, isApproved: true })}>Approve</button>}
        {one.approvalStatus === 'approved' && <button type="button" disabled={busy || commissionBps === one.commissionBps} className={smallButton} onClick={() => void onAnswer({ commissionBps, isApproved: true })}>Save commission</button>}
        <input aria-label={`Why ${services[one.service].name} is sent back`} placeholder="Reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="h-9 w-32 rounded-lg border border-slate-300 px-2 text-xs" />
        <button type="button" disabled={busy || reason.trim().length < 3} className={smallButton} onClick={() => void onAnswer({ commissionBps, isApproved: false, reason: reason.trim() })}>{one.approvalStatus === 'approved' ? 'Stop' : 'Send back'}</button>
      </div>
    </li>
  )
}
