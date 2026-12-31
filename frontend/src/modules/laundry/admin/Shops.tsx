import { useCallback, useEffect, useState } from 'react'
import { Eye, Pencil, ShieldCheck, ShieldX, Star, Store } from 'lucide-react'
import { services, type ServiceId } from '@shared/contracts/laundry'
import { adminShopSchema, sampleCommission, settingsSchema, type AdminShop } from '@shared/contracts/laundry/admin'
import { adminApplicationSchema } from '@shared/contracts/partners'
import { ExportMenu } from '../../../admin/board/lists'
import { inForm, rupees, toBps, words } from '../../../admin/kit'
import { ActionError, box, button, Cell, control, Field, IconButton, Pill, PillTabs, plainButton, SearchBox, smallButton, StatCards, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { api as partnersApi } from '../../../admin/partners/api'
import { applicationStatusNames, PaperList } from '../../../admin/partners/Review'
import { photoUrl } from '../../../shell/session'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, fetchShops, mapLink, when } from './api'

const fetchSettings = () => api('/settings', settingsSchema)
type Tab = 'all' | 'waiting' | 'approved' | 'rejected' | 'suspended'
const tones: Record<AdminShop['approvalStatus'], Tone> = { approved: 'green', draft: 'grey', pending: 'amber', rejected: 'red', suspended: 'red' }
/** A new shop, or an approved one that asks for one more service. */
export const isWaiting = (shop: AdminShop) => shop.approvalStatus === 'pending' || (shop.approvalStatus === 'approved' && shop.services.some(({ approvalStatus, isOn }) => isOn && approvalStatus === 'pending'))

export const ShopCommissionsPage = () => <Commissions />

export function ShopsPage() {
  const state = useLoad(fetchShops)
  return <LoadState {...state}>{(shops) => <List shops={shops} onChanged={(shop) => state.setData(shops.map((one) => (one.id === shop.id ? shop : one)))} />}</LoadState>
}

const sorts = {
  newest: ['Newest first', (a: AdminShop, b: AdminShop) => (b.requestedAt ?? '').localeCompare(a.requestedAt ?? '')], name: ['Name A to Z', (a: AdminShop, b: AdminShop) => a.name.localeCompare(b.name)],
  rating: ['Best rated', (a: AdminShop, b: AdminShop) => b.rating - a.rating], orders: ['Most open orders', (a: AdminShop, b: AdminShop) => b.openOrders - a.openOrders],
} as const
const fits = (shop: AdminShop, one: Tab) => one === 'all' || (one === 'waiting' ? isWaiting(shop) : shop.approvalStatus === one)
const isTaking = (shop: AdminShop) => shop.approvalStatus === 'approved' && shop.isActive

function List({ shops, onChanged }: { shops: AdminShop[]; onChanged: (shop: AdminShop) => void }) {
  const [tab, setTab] = useState<Tab>('all')
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('')
  const [sort, setSort] = useState<keyof typeof sorts>('newest')
  const [openId, setOpenId] = useState<string>()
  const query = search.trim().toLowerCase()
  const rows = shops.filter((shop) => fits(shop, tab) && (!city || shop.city === city) && `${shop.name} ${shop.ownerName} ${shop.phone} ${shop.city}`.toLowerCase().includes(query)).sort(sorts[sort][1])
  const { shown, start, pager } = usePager(rows)
  const open = shops.find(({ id }) => id === openId)
  const exportRows = () => rows.map((shop, i) => [i + 1, shop.name, shop.ownerName, shop.phone, [shop.area, shop.city].filter(Boolean).join(', '), shop.services.filter(({ isOn }) => isOn).length, shop.openOrders, shop.ratingCount ? shop.rating.toFixed(1) : '', words(shop.approvalStatus), isTaking(shop) ? 'Yes' : 'No'])
  return (
    <div className="space-y-6">
      <StatCards stats={[
        { label: 'Total shops', value: shops.length, icon: Store, tone: 'blue' }, { label: 'Taking orders', value: shops.filter(isTaking).length, icon: ShieldCheck, tone: 'green' },
        { label: 'Stopped or offline', value: shops.filter((shop) => ['approved', 'suspended'].includes(shop.approvalStatus) && !isTaking(shop)).length, icon: ShieldX, tone: 'red' }, { label: 'Waiting for approval', value: shops.filter(isWaiting).length, icon: Eye, tone: 'amber' },
      ]} />
      <PillTabs value={tab} onChange={setTab} tabs={(['all', 'waiting', 'approved', 'rejected', 'suspended'] as const).map((value) => ({ value, label: words(value), count: shops.filter((shop) => fits(shop, value)).length }))} />
      <Toolbar note="Customers see a shop once it is approved, and only the services that are approved.">
        <SearchBox label="Search name, owner or phone" value={search} onChange={setSearch} />
        <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={control}><option value="">All cities</option>{[...new Set(shops.map((shop) => shop.city))].sort().map((one) => <option key={one}>{one}</option>)}</select>
        <select aria-label="Order of the list" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={control}>{Object.entries(sorts).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</select>
        <ExportMenu title="Laundry Shops" columns={['SL', 'Shop', 'Owner', 'Phone', 'City', 'Services', 'Open orders', 'Rating', 'Status', 'Takes orders']} disabled={!rows.length} load={exportRows} />
      </Toolbar>
      <TableCard columns={['SL', 'Shop Info', 'Owner Info', 'City', 'Services', 'Open Orders', 'Rating', 'Status', { label: 'Action', className: 'text-center' }]} isEmpty={!rows.length} empty="No Data Found" emptyNote="No shops match your search" footer={pager}>
        {shown.map((shop, i) => (
          <tr key={shop.id} className="hover:bg-slate-50/80">
            <Cell className="font-medium">{start + i + 1}</Cell>
            <Cell><button type="button" className="flex items-center gap-3 text-left" onClick={() => setOpenId(shop.id)}><Thumb src={shop.photos[0] ?? ''} name={shop.name} /><span className="font-semibold text-slate-900 hover:underline">{shop.name}</span></button></Cell>
            <Cell><p className="font-medium">{shop.ownerName}</p><p className="text-xs text-slate-500">{shop.phone}</p></Cell>
            <Cell>{[shop.area, shop.city].filter(Boolean).join(', ')}</Cell>
            <Cell>{shop.services.filter(({ isOn }) => isOn).length}{shop.services.some(({ approvalStatus, isOn }) => isOn && approvalStatus === 'pending') && <p className="text-xs text-amber-700">Some wait</p>}</Cell>
            <Cell>{shop.openOrders}</Cell>
            <Cell className="whitespace-nowrap">{shop.ratingCount ? <><Star className="mr-1 inline size-4 fill-amber-400 text-amber-400" />{shop.rating.toFixed(1)} <span className="text-xs text-slate-500">({shop.ratingCount})</span></> : <span className="text-slate-400">New</span>}</Cell>
            <Cell className="space-y-1"><Pill tone={tones[shop.approvalStatus]}>{words(shop.approvalStatus)}</Pill>{shop.approvalStatus === 'approved' && <p className={`text-xs font-medium ${shop.isActive ? 'text-emerald-700' : 'text-slate-500'}`}>{shop.isActive ? 'Takes orders' : 'Offline'}</p>}{shop.rejectionReason && <p className="max-w-52 text-xs text-rose-600">{shop.rejectionReason}</p>}</Cell>
            <Cell className="text-center"><IconButton icon={Eye} label={`${isWaiting(shop) ? 'Check' : 'View'} ${shop.name}`} onClick={() => setOpenId(shop.id)} /></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <ShopWindow key={open.id} shop={open} onClose={() => setOpenId(undefined)} onChanged={onChanged} />}
    </div>
  )
}

/** The rate of each service that a shop offers: its own, or the usual one of Platform Rates & Fees. */
function Commissions() {
  const state = useLoad(fetchShops)
  const settings = useLoad(fetchSettings)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const usual = (service: ServiceId) => settings.data?.commission[service] ?? sampleCommission[service]
  const rows = (state.data ?? []).filter((shop) => ['approved', 'suspended'].includes(shop.approvalStatus) && `${shop.name} ${shop.ownerName} ${shop.phone} ${shop.city}`.toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, start, pager } = usePager(rows)
  const open = state.data?.find(({ id }) => id === openId)
  const ratesOf = (shop: AdminShop) => shop.services.filter(({ isOn, service }) => isOn && service !== 'pickup_delivery').map(({ service, commissionBps }) => ({ name: services[service].name, isOwn: commissionBps !== null, percent: `${inForm(commissionBps ?? usual(service))}%` }))
  return (
    <LoadState {...state}>
      {(shops) => (
        <div className="space-y-6">
          <Toolbar note="A rate in blue is agreed with that shop. The others are the usual rates of Platform Rates & Fees. A change counts for new orders.">
            <SearchBox label="Search name, owner or phone" value={search} onChange={setSearch} />
            <ExportMenu title="Shop Commissions" columns={['Shop', 'City', 'Service', 'Commission', 'Agreed with the shop']} disabled={!rows.length} load={() => rows.flatMap((shop) => ratesOf(shop).map(({ name, percent, isOwn }) => [shop.name, shop.city, name, percent, isOwn ? 'Yes' : 'No']))} />
          </Toolbar>
          <TableCard columns={['SL', 'Shop', 'Owner', 'Commission', { label: 'Action', className: 'text-center' }]} isEmpty={!rows.length} empty="No Data Found" emptyNote="No approved shop matches your search" footer={pager}>
            {shown.map((shop, i) => (
              <tr key={shop.id} className="hover:bg-slate-50/80">
                <Cell className="font-medium">{start + i + 1}</Cell><Cell><p className="font-semibold text-slate-900">{shop.name}</p><p className="text-xs text-slate-500">{shop.city}</p></Cell><Cell><p className="font-medium">{shop.ownerName}</p><p className="text-xs text-slate-500">{shop.phone}</p></Cell>
                <Cell><div className="flex flex-wrap gap-1.5">{ratesOf(shop).map(({ name, percent, isOwn }) => <Pill key={name} tone={isOwn ? 'blue' : 'grey'}>{name}: {percent}</Pill>)}</div></Cell>
                <Cell className="text-center"><IconButton icon={Pencil} label={`Change the commission of ${shop.name}`} onClick={() => setOpenId(shop.id)} /></Cell>
              </tr>
            ))}
          </TableCard>
          {open && <ShopWindow key={open.id} shop={open} onClose={() => setOpenId(undefined)} onChanged={(shop) => state.setData(shops.map((one) => (one.id === shop.id ? shop : one)))} />}
        </div>
      )}
    </LoadState>
  )
}

const drivers = { counter: 'Counter only', infinity: 'Infinity riders', own: 'Own people' }
/** The papers that the owner sent at the sign-up. Opening them is recorded, because they show identity and bank details. */
function OwnerPapers({ id, onChecked, onChanged }: { id: string; onChecked: (waiting: number) => void; onChanged: () => unknown }) {
  const state = useLoad(useCallback(() => partnersApi(`/applications/${id}`, adminApplicationSchema), [id]))
  const waiting = state.data?.documents.filter(({ document }) => document?.status === 'pending').length
  useEffect(() => { if (waiting !== undefined) onChecked(waiting) }, [onChecked, waiting])
  return <LoadState {...state}>{({ documents }) => <PaperList documents={documents} reload={state.reload} onChanged={onChanged} />}</LoadState>
}

/** All there is to know about a shop. While it asks to join, the papers of its owner are here too, and one answer opens it. `onPapers` is told when a paper was answered. */
export function ShopWindow({ shop, onClose, onChanged, onPapers }: { shop: AdminShop; onClose: () => void; onChanged: (shop: AdminShop) => void; onPapers?: () => unknown }) {
  /** How many papers nobody has answered. Undefined until they are loaded. */
  const [waiting, setWaiting] = useState<number>()
  const [papers, setPapers] = useState(shop.signup?.status)
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const send = (path: string, body: object) => run(async () => { onChanged(await api(`/shops/${shop.id}${path}`, adminShopSchema, { method: 'POST', body })); setReason('') })
  const answer = (what: 'approve' | 'reject' | 'suspend' | 'restore') => void send('/answer', { answer: what, reason: reason.trim() })
  const facts: [string, React.ReactNode][] = [
    ['Owner', `${shop.ownerName}, ${shop.phone}`], ['Address', <>{[shop.addressLine, shop.area, shop.city, shop.state, shop.pincode].filter(Boolean).join(', ')} <a className="font-medium text-blue-600" href={mapLink(shop.location)} target="_blank" rel="noreferrer">Map</a></>],
    ['Hours', `${shop.openTime} to ${shop.closeTime}, ${shop.radiusKm} km around`], ['Pickup and return', `${drivers[shop.pickupBy]} (${rupees(shop.pickupPaise)}), ${drivers[shop.returnBy]} (${rupees(shop.returnPaise)})`], ['Self-drop', shop.takesSelfDrop ? 'Yes' : 'No'], ['Cash', shop.takesCash ? 'Yes' : 'No'],
    ['Smallest order', shop.minimumPaise ? rupees(shop.minimumPaise) : 'Any'], ['Express', shop.expressHours ? `${shop.expressHours} hours, + ${inForm(shop.expressBps)}%` : 'No'], ['Damage rules', shop.damagePolicy || 'Not written'], ['Papers of the owner', papers ? applicationStatusNames[papers] : 'None were sent'], ['Sent', shop.requestedAt ? when(shop.requestedAt) : '-'],
  ]
  const needsReason = reason.trim().length < 3
  const isJoining = shop.approvalStatus === 'pending' || shop.approvalStatus === 'rejected'
  const papersChanged = async () => {
    // A refused paper sends the sign-up back, so the state of the shop has to be asked again.
    const fresh = (await fetchShops()).find(({ id }) => id === shop.id)
    if (fresh) { setPapers(fresh.signup?.status); onChanged(fresh) }
    await onPapers?.()
  }
  const blocked = shop.missing.length > 0 ? 'The shop is not complete yet.'
    : !shop.signup ? '' : papers === 'approved' ? ''
      : papers !== 'pending' ? 'The papers were sent back. The owner has to send them again first.'
        : waiting === undefined ? 'Loading the papers.' : waiting > 0 ? `Look at each paper and approve it first. ${waiting} ${waiting === 1 ? 'is' : 'are'} still waiting.` : ''
  return (
    <Window title={shop.name} note={`${words(shop.approvalStatus)} · ${shop.openOrders} open orders`} onClose={onClose} wide>
      {shop.photos.length > 0 && <div className="flex flex-wrap gap-2">{shop.photos.map((path) => <img key={path} src={photoUrl(path)} alt="" className="h-24 rounded-xl object-cover" />)}</div>}
      {shop.about && <p>{shop.about}</p>}
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{facts.map(([name, value]) => <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="font-medium text-slate-900">{value}</dd></div>)}</dl>
      {shop.missing.length > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">Still missing: {shop.missing.join(' ')}</p>}
      {shop.rejectionReason && <p className="text-rose-700">{shop.rejectionReason}</p>}
      <h3 className="text-base font-bold text-slate-900">Services</h3>
      <ul className="divide-y divide-slate-100">{shop.services.map((one) => <ServiceLine key={one.service} one={one} busy={busy} isNew={shop.approvalStatus === 'pending'} onAnswer={(body) => send(`/services/${one.service}`, body)} />)}</ul>
      {isJoining && <h3 className="text-base font-bold text-slate-900">Papers of the owner</h3>}
      {isJoining && (shop.signup ? <OwnerPapers id={shop.signup.id} onChecked={setWaiting} onChanged={papersChanged} /> : <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">This owner has sent no papers. Check who they are before you approve.</p>)}
      <ActionError error={error} />
      <Field label="Reason" note="The owner reads it. It is needed to send back or to stop a shop."><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} /></Field>
      <div className="flex flex-wrap gap-3">
        {isJoining && <button type="button" disabled={busy || blocked !== ''} className={button} onClick={() => answer('approve')}>Approve the shop and its services</button>}
        {shop.approvalStatus === 'pending' && <button type="button" disabled={busy || needsReason} className={plainButton} onClick={() => answer('reject')}>Send back</button>}
        {shop.approvalStatus === 'approved' && <button type="button" disabled={busy || needsReason} className={plainButton} onClick={() => answer('suspend')}>Stop new orders</button>}
        {shop.approvalStatus === 'suspended' && <button type="button" disabled={busy} className={button} onClick={() => answer('restore')}>Allow orders again</button>}
      </div>
      {isJoining && blocked && <p className="text-sm text-amber-700">{blocked}</p>}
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
