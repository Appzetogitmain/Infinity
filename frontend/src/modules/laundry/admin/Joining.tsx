import { useState } from 'react'
import { Eye, Grid2x2, Hourglass, Store, Undo2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { services } from '@shared/contracts/laundry'
import type { AdminShop } from '@shared/contracts/laundry/admin'
import { adminApplicationRowSchema } from '@shared/contracts/partners'
import { Cell, IconButton, Pill, PillTabs, SearchBox, StatCards, TableCard, Thumb, Toolbar, usePager } from '../../../admin/look'
import { api as partnersApi } from '../../../admin/partners/api'
import { ApplicationStatusPill, ReviewWindow } from '../../../admin/partners/Review'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { fetchShops, when } from './api'
import { ShopWindow } from './Shops'

/** Every shop, and the sign-ups whose owner has not sent a shop yet. */
async function fetchJoining() {
  const [shops, signups] = await Promise.all([fetchShops(), partnersApi('/applications?service=laundry', z.array(adminApplicationRowSchema))])
  const known = new Set(shops.map(({ signup }) => signup?.id))
  return { shops, unfinished: signups.filter(({ id }) => !known.has(id)) }
}

const tabs = ['ready', 'unfinished', 'services', 'back'] as const
type Tab = (typeof tabs)[number]
const names: Record<Tab, string> = { back: 'Sent back', ready: 'Ready to check', services: 'New services', unfinished: 'Shop not finished' }
const notes: Record<Tab, string> = {
  back: 'The shop or a paper was sent back with a reason. It comes to "Ready to check" when the owner sends it again.',
  ready: 'Check the papers and the shop in one window. One approval opens the shop with the services it chose.',
  services: 'Services that an approved shop added later. Customers see one only after you approve it.',
  unfinished: 'They sent their papers and have not sent a shop yet. You can already check the papers.',
}
const waitingOf = (shop: AdminShop) => shop.services.filter(({ isOn, approvalStatus }) => isOn && approvalStatus === 'pending').map(({ service }) => service)

type Row = { id: string; name: string; photo: string; owner: string; phone: string; city: string; chosen: string[]; papers: AdminShop['signup']; at: string | null; reason: string; kind: 'shop' | 'signup' }
const rowOf = (shop: AdminShop): Row => ({
  at: shop.requestedAt, chosen: (shop.approvalStatus === 'approved' ? waitingOf(shop) : shop.services.filter(({ isOn }) => isOn).map(({ service }) => service)).map((id) => services[id].name), city: [shop.area, shop.city].filter(Boolean).join(', '), id: shop.id, kind: 'shop',
  name: shop.name, owner: shop.ownerName, papers: shop.signup, phone: shop.phone, photo: shop.photos[0] ?? '', reason: shop.rejectionReason || (shop.signup?.status === 'rejected' ? 'A paper was sent back' : ''),
})

/** The only place where a shop joins: the papers of its owner, the shop and its services in one window, and services that were added later. */
export function JoiningRequestsPage() {
  const state = useLoad(fetchJoining)
  // The dashboard opens the new services directly.
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(tabs.find((one) => one === params.get('tab')) ?? 'ready')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<Pick<Row, 'id' | 'kind'>>()
  const { shops = [], unfinished = [] } = state.data ?? {}
  const isBack = (shop: AdminShop) => shop.approvalStatus === 'rejected' || (shop.approvalStatus === 'pending' && shop.signup?.status === 'rejected')
  const lists: Record<Tab, Row[]> = {
    back: shops.filter(isBack).map(rowOf), ready: shops.filter((shop) => shop.approvalStatus === 'pending' && !isBack(shop)).map(rowOf), services: shops.filter((shop) => shop.approvalStatus === 'approved' && waitingOf(shop).length > 0).map(rowOf),
    unfinished: unfinished.map((one) => ({ at: one.submittedAt, chosen: [], city: one.city, id: one.id, kind: 'signup', name: one.businessName, owner: one.ownerName, papers: { id: one.id, status: one.status }, phone: one.phone, photo: '', reason: '' })),
  }
  const rows = lists[tab].filter((row) => `${row.name} ${row.owner} ${row.phone} ${row.city}`.toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, start, pager } = usePager(rows)
  const shop = open?.kind === 'shop' ? shops.find(({ id }) => id === open.id) : undefined
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <StatCards stats={[{ icon: Eye, label: names.ready, tone: 'amber', value: lists.ready.length }, { icon: Hourglass, label: names.unfinished, value: lists.unfinished.length }, { icon: Grid2x2, label: names.services, tone: 'violet', value: lists.services.length }, { icon: Undo2, label: names.back, tone: 'red', value: lists.back.length }]} />
          <PillTabs value={tab} onChange={setTab} tabs={tabs.map((value) => ({ count: lists[value].length, label: names[value], value }))} />
          <Toolbar note={notes[tab]}><SearchBox label="Search name, owner or phone" value={search} onChange={setSearch} /></Toolbar>
          <TableCard columns={['SL', 'Shop', 'Owner', 'City', tab === 'services' ? 'Waiting for approval' : 'Services', 'Papers', 'Sent', { className: 'text-center', label: 'Action' }]} isEmpty={!rows.length} empty="No Data Found" emptyNote="Nobody is waiting here" footer={pager}>
            {shown.map((row, i) => (
              <tr key={row.id} className="hover:bg-slate-50/80">
                <Cell className="font-medium">{start + i + 1}</Cell>
                <Cell><div className="flex items-center gap-3">{row.kind === 'shop' ? <Thumb src={row.photo} name={row.name} /> : <span className="flex size-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Store className="size-5" /></span>}<span className="font-semibold text-slate-900">{row.name}</span></div></Cell>
                <Cell><p className="font-medium">{row.owner}</p><p className="text-xs text-slate-500">{row.phone}</p></Cell><Cell>{row.city}</Cell>
                <Cell>{row.chosen.length ? <div className="flex max-w-md flex-wrap gap-1">{row.chosen.map((name) => <Pill key={name}>{name}</Pill>)}</div> : <span className="text-xs text-slate-500">No shop yet</span>}</Cell>
                <Cell>{row.papers ? <ApplicationStatusPill status={row.papers.status} /> : <Pill>None sent</Pill>}</Cell>
                <Cell className="whitespace-nowrap">{row.at ? when(row.at) : '-'}{row.reason && <p className="mt-1 max-w-60 text-xs whitespace-normal text-rose-600">{row.reason}</p>}</Cell>
                <Cell className="text-center"><IconButton icon={Eye} label={`Check ${row.name}`} onClick={() => setOpen(row)} /></Cell>
              </tr>
            ))}
          </TableCard>
          {shop && <ShopWindow key={shop.id} shop={shop} onClose={() => setOpen(undefined)} onChanged={(next) => state.setData({ shops: shops.map((one) => (one.id === next.id ? next : one)), unfinished })} onPapers={state.reload} />}
          {open?.kind === 'signup' && <ReviewWindow id={open.id} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}
