import { useState } from 'react'
import { MapPin, Navigation, Search } from 'lucide-react'
import { liveSchema, liveStoreSchema, type LivePartner, type LiveStore } from '@shared/contracts/grocery/admin-desk'
import { ActionError, card, control, PillTabs, plainButton, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { mapUrl, StatusPill, useEvery, useNewest } from './desk'
import { OrdersPage } from './Orders'
import { base, OrderTable } from './OrderTable'
import { api, dateTime, rupees, words } from './parts'

const REFRESH_MS = 15_000
const fetchLive = () => api('/live', liveSchema)

type Tab = 'stores' | 'partners' | 'orders'
/** A store or a delivery partner, as the list and the card show it. */
type Item = {
  id: string
  name: string
  phone: string
  isOn: boolean
  status: string
  statusNote: string
  second: [label: string, value: string]
  address: string
  point: { latitude: number; longitude: number } | null
  store?: LiveStore
}

const fromStore = (store: LiveStore): Item => ({
  id: store.id,
  name: store.name,
  phone: store.phone,
  isOn: store.isAcceptingOrders,
  status: store.isAcceptingOrders ? 'Accepting orders' : 'Not accepting',
  statusNote: store.isAcceptingOrders ? store.closedReason : '',
  second: ['Live orders', String(store.liveOrders)],
  address: store.address,
  point: store,
  store,
})
const fromPartner = (partner: LivePartner): Item => {
  const { latitude, longitude, locatedAt } = partner
  return {
    id: partner.id,
    name: partner.name || 'No name yet',
    phone: partner.phone,
    isOn: partner.isOnline,
    status: partner.isOnline ? 'Online' : 'Offline',
    statusNote: '',
    second: ['Vehicle', [words(partner.vehicleType), partner.vehicleNumber].filter(Boolean).join(' · ')],
    address: locatedAt ? `Last seen ${dateTime(locatedAt)}` : 'No location sent yet',
    point: latitude === null || longitude === null ? null : { latitude, longitude },
  }
}

/** Who is open and online now. It looks again every 15 seconds. */
export function LiveOrdersPage() {
  const state = useNewest(fetchLive)
  const [tab, setTab] = useState<Tab>('stores')
  useEvery(REFRESH_MS, state.reload)
  return (
    <LoadState {...state}>
      {({ stores, partners }) => (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-slate-500">Sellers, delivery partners and orders that are not finished yet. Updates every 15 seconds.</p>
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'stores', label: 'Sellers', count: stores.length },
                { value: 'partners', label: 'Delivery Partners', count: partners.length },
                { value: 'orders', label: 'Live Orders', count: stores.reduce((sum, store) => sum + store.liveOrders, 0) },
              ]}
            />
          </div>
          {tab === 'orders' ? (
            <OrdersPage list="live" />
          ) : (
            <Monitor key={tab} noun={tab === 'stores' ? 'sellers' : 'partners'} items={tab === 'stores' ? stores.map(fromStore) : partners.map(fromPartner)} onChanged={state.reload} />
          )}
        </div>
      )}
    </LoadState>
  )
}

const Dot = ({ isOn }: { isOn: boolean }) => <span className={`size-2.5 shrink-0 rounded-full ${isOn ? 'bg-emerald-500' : 'bg-slate-300'}`} />

function Monitor({ noun, items, onChanged }: { noun: string; items: Item[]; onChanged: () => Promise<unknown> }) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string>()
  const wanted = query.trim().toLowerCase()
  const shown = items.filter((item) => `${item.name} ${item.phone}`.toLowerCase().includes(wanted))
  const selected = items.find((item) => item.id === chosen) ?? items[0]
  const Icon = noun === 'sellers' ? MapPin : Navigation
  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className={`${card} flex max-h-160 flex-col p-5 lg:col-span-4`}>
        <h2 className="mb-4 text-lg font-bold text-slate-900">All {words(noun)}</h2>
        <label className="relative mb-4">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input aria-label={`Search ${noun}`} placeholder={`Search ${noun}...`} value={query} onChange={(e) => setQuery(e.target.value)} className={`${control} w-full pl-10`} />
        </label>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {shown.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selected?.id}
                onClick={() => setChosen(item.id)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left ${item.id === selected?.id ? 'border-blue-200 bg-blue-50/50' : 'border-transparent hover:bg-slate-50'}`}
              >
                <span className="rounded-full bg-slate-100 p-2.5">
                  <Icon className="size-4 text-slate-500" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">{item.name}</span>
                  <span className="block text-xs text-slate-500">{item.phone}</span>
                </span>
                <Dot isOn={item.isOn} />
              </button>
            </li>
          ))}
          {!shown.length && <li className="py-10 text-center text-sm text-slate-500">No {noun} found.</li>}
        </ul>
      </div>
      <div className="min-w-0 lg:col-span-8">
        {selected ? (
          <Details key={selected.id} item={selected} onChanged={onChanged} />
        ) : (
          <div className={`${card} p-16 text-center text-sm text-slate-500`}>There are no {noun} yet.</div>
        )}
      </div>
    </div>
  )
}

const Tile = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="rounded-2xl border border-slate-200 p-5">
    <p className="text-[11px] font-bold tracking-widest text-slate-500 uppercase">{label}</p>
    <p className="mt-3 text-xl font-bold text-slate-900">{value}</p>
    {note && <p className="mt-1 text-xs text-amber-700">{note}</p>}
  </div>
)

function Details({ item, onChanged }: { item: Item; onChanged: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const { store } = item
  const toggle = (to: LiveStore) =>
    void run(async () => {
      await api(`/live/stores/${to.id}`, liveStoreSchema, { method: 'PUT', body: { isAcceptingOrders: !to.isAcceptingOrders } })
      await onChanged()
    })
  return (
    <div className="space-y-6">
      <div className={`${card} space-y-6 p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              {item.name} <Dot isOn={item.isOn} />
            </h2>
            <p className="text-sm text-slate-500">{item.phone}</p>
          </div>
          {store && (
            <button type="button" disabled={busy} className={plainButton} onClick={() => toggle(store)}>
              {store.isAcceptingOrders ? 'Stop accepting orders' : 'Start accepting orders'}
            </button>
          )}
        </div>
        <ActionError error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Tile label="Current status" value={item.status} note={item.statusNote} />
          <Tile label={item.second[0]} value={item.second[1]} />
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <MapPin className="size-4 text-rose-500" />
          <span className="flex-1 font-medium text-slate-900">{item.address}</span>
          {item.point && (
            <a href={mapUrl(item.point)} target="_blank" rel="noreferrer" className={plainButton}>
              Open in Google Maps
            </a>
          )}
        </div>
      </div>
      {store && (
        <OrderTable
          list="live"
          filters={`storeId=${store.id}`}
          file="grocery-live-orders"
          note="Orders of this seller that are not finished yet"
          size={10}
          columns={[
            base.number,
            base.date,
            base.customerName,
            { label: 'Total Amount', show: (o) => rupees(o.bill.totalPaise) },
            { label: 'Order Status', show: (o) => <StatusPill status={o.status} /> },
          ]}
        />
      )}
    </div>
  )
}
