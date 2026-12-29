import { useCallback, useState } from 'react'
import { z } from 'zod'
import { Boxes, Building2, ClipboardCheck, ClipboardList, FileText, Gift, Grid2x2, House, LayoutGrid, MapPin, PackageCheck, PackageOpen, Receipt, Route as RouteIcon, ScanBarcode, Snowflake, Truck, Undo2, Users } from 'lucide-react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { AccountDto } from '@shared/contracts/accounts'
import { can, invoiceDetailSchema, invoiceSchema, meSchema, roleNames, type MeDto, type Permission, type WarehouseDto } from '@shared/contracts/warehousing'
import { ActionError, button, Panel, plainButton, smallControl, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { VendorLayout, type VendorPage } from '../../../vendor/VendorLayout'
import { InvoiceList } from '../Invoices'
import { partnerApi, post, useWarehouseApi } from './api'
import { ArrivalsPage, DispatchPage, PickingPage, WarehouseOrdersPage } from './Floor'
import { JobsPage, LoadsPage } from './Loads'
import { BoardPage, WarehouseContractsPage, WarehouseStockPage } from './Office'
import { ContractsPage, SellerForm, SpacesPage } from './Seller'
import { ProductsPage, SellerArrivalsPage, SellerStockPage } from './SellerGoods'
import { SellerOrdersPage } from './SellerOrders'
import { SellerColdPage, SellerCountsPage, SellerInvoicesPage, SellerJobsPage, SellerLoadsPage, SellerReturnsPage } from './SellerWork'
import { PlacesPage, StaffPage, WarehouseForm } from './Setup'
import { ColdPage, CountsPage, ReturnsPage, ShelvesPage } from './Work'

const base = '/vendor/warehousing'
const sellerBase = `${base}/seller`
const warehouseBase = (id: string) => `${base}/w/${id}`
const fetchMe = () => partnerApi('/me', meSchema)

type Entry = [path: string, label: string, icon: VendorPage['icon'], needs?: Permission]
const sellerPages: Entry[] = [
  ['', 'Products', Boxes], ['orders', 'Orders', ClipboardList], ['arrivals', 'Send goods', PackageOpen], ['stock', 'Stock and movements', Grid2x2], ['returns', 'Returns', Undo2], ['loads', 'Move and collect', RouteIcon], ['jobs', 'Packing jobs', Gift], ['counts', 'Stock counts', ClipboardCheck], ['cold', 'Cold rooms', Snowflake],
  ['spaces', 'Find space', MapPin], ['contracts', 'Contracts', FileText], ['invoices', 'Invoices', Receipt], ['business', 'Your business', Building2],
]
const setupPages: Entry[] = [['places', 'Zones and bins', Grid2x2, 'view'], ['staff', 'Staff', Users, 'manage'], ['details', 'Warehouse details', Building2, 'view']]
const warehousePages: Entry[] = [
  ['', 'What waits', House, 'view'], ['arrivals', 'Arrivals', PackageOpen, 'floor'], ['orders', 'Orders', ClipboardList, 'view'], ['picking', 'Pick and pack', ScanBarcode, 'floor'], ['dispatch', 'Dispatch', Truck, 'dispatch'], ['stock', 'Stock', Boxes, 'view'],
  ['returns', 'Returns', Undo2, 'floor'], ['loads', 'Transfers', RouteIcon, 'floor'], ['jobs', 'Packing jobs', Gift, 'floor'], ['counts', 'Stock counts', ClipboardCheck, 'floor'], ['shelves', 'Pick shelves', LayoutGrid, 'floor'], ['cold', 'Cold rooms', Snowflake, 'view'],
  ['contracts', 'Contracts', FileText, 'manage'], ['invoices', 'Invoices', Receipt, 'manage'], ...setupPages,
]
const linksOf = (root: string, entries: Entry[]): VendorPage[] => entries.map(([path, label, icon]) => ({ to: path ? `${root}/${path}` : root, label, icon }))

/** Warehousing (M09) on the web: for sellers who store goods, and for the people of a warehouse. One login can be both. */
export function WarehousingVendor({ account }: { account: AccountDto }) {
  const state = useLoad(fetchMe)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const me = state.data
  const isSeller = pathname.startsWith(sellerBase)
  const warehouse = me?.warehouses.find(({ id }) => pathname.startsWith(warehouseBase(id)))
  const allowed = (entries: Entry[]) => entries.filter(([, , , needs]) => !needs || (warehouse && can(warehouse.role, needs)))
  const links = isSeller && me?.seller ? linksOf(sellerBase, sellerPages) : warehouse ? linksOf(warehouseBase(warehouse.id), allowed(warehouse.approvalStatus === 'approved' ? warehousePages : setupPages)) : []
  const title = links.find(({ to }) => to === pathname)?.label ?? 'Warehousing'
  const top = me && (me.seller || me.warehouses.length > 0) && (
    <select aria-label="What you work on" className={smallControl} value={isSeller ? sellerBase : warehouse ? warehouseBase(warehouse.id) : ''} onChange={(e) => void navigate(e.target.value || base)}>
      <option value={`${base}/start`}>Start</option>
      {me.seller && <option value={sellerBase}>My goods: {me.seller.businessName}</option>}
      {me.warehouses.map((one) => <option key={one.id} value={warehouseBase(one.id)}>{one.name} ({roleNames[one.role]})</option>)}
    </select>
  )
  return (
    <VendorLayout business="Warehousing" pages={links} title={title} top={top}>
      <LoadState {...state}>
        {(data) => (
          <Routes>
            <Route index element={<Navigate to={startOf(data)} replace />} />
            <Route path="start" element={<Start me={data} onChanged={state.reload} />} />
            <Route path="add" element={<WarehouseForm phone={account.phone} onSaved={async (id) => { await state.reload(); await navigate(warehouseBase(id)) }} />} />
            <Route path="seller/*" element={data.seller ? <SellerPages account={account} me={data} onSaved={state.reload} /> : <SellerForm account={account} seller={null} onSaved={state.reload} />} />
            {warehouse && <Route path={`w/${warehouse.id}/*`} element={<WarehousePages key={warehouse.id} warehouse={warehouse} account={account} onSaved={state.reload} />} />}
            <Route path="*" element={<Navigate to={base} replace />} />
          </Routes>
        )}
      </LoadState>
    </VendorLayout>
  )
}

/** With only one thing to work on, it opens at once. */
const startOf = ({ seller, warehouses, invites }: MeDto) => {
  const places = [...(seller ? [sellerBase] : []), ...warehouses.map(({ id }) => warehouseBase(id))]
  return places.length === 1 && !invites.length ? places[0]! : `${base}/start`
}

function Start({ me, onChanged }: { me: MeDto; onChanged: () => Promise<unknown> }) {
  const navigate = useNavigate()
  const { run, busy, error } = useAction()
  const [accepted, setAccepted] = useState('')
  const accept = (id: string, name: string) => run(async () => { await partnerApi(`/invites/${id}/accept`, z.unknown(), post()); setAccepted(name); await onChanged() })
  return (
    <div className="space-y-6">
      <ActionError error={error} />
      {accepted && <p role="status" className="text-sm text-emerald-700">You now work at {accepted}. Choose it above.</p>}
      {me.invites.map((invite) => (
        <Panel key={invite.id} title={`${invite.warehouseName} invites you`} note={`As ${roleNames[invite.role].toLowerCase()}`}><button type="button" className={button} disabled={busy} onClick={() => void accept(invite.id, invite.warehouseName)}>Accept</button></Panel>
      ))}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Store and ship my goods" note="Find space, send your products, and let the warehouse pack your orders."><button type="button" className={button} onClick={() => void navigate(sellerBase)}>{me.seller ? 'Open my goods' : 'Start as a seller'}</button></Panel>
        <Panel title="Run a warehouse" note="Rent out space, and receive, pick, pack and hand over the goods of sellers.">
          <div className="flex flex-wrap gap-3">
            {me.warehouses.map(({ id, name }) => <button key={id} type="button" className={button} onClick={() => void navigate(warehouseBase(id))}>Open {name}</button>)}
            <button type="button" className={plainButton} onClick={() => void navigate(`${base}/add`)}>Add a warehouse</button>
          </div>
        </Panel>
      </div>
    </div>
  )
}

function SellerPages({ account, me, onSaved }: { account: AccountDto; me: MeDto; onSaved: () => Promise<unknown> }) {
  const navigate = useNavigate()
  return (
    <Routes>
      <Route index element={<ProductsPage />} />
      <Route path="orders" element={<SellerOrdersPage />} />
      <Route path="arrivals" element={<SellerArrivalsPage />} />
      <Route path="stock" element={<SellerStockPage />} />
      <Route path="spaces" element={<SpacesPage onAsked={() => void navigate(`${sellerBase}/contracts`)} />} />
      <Route path="contracts" element={<ContractsPage account={account} />} />
      <Route path="returns" element={<SellerReturnsPage />} />
      <Route path="loads" element={<SellerLoadsPage />} />
      <Route path="jobs" element={<SellerJobsPage />} />
      <Route path="counts" element={<SellerCountsPage />} />
      <Route path="cold" element={<SellerColdPage />} />
      <Route path="invoices" element={<SellerInvoicesPage account={account} />} />
      <Route path="business" element={<SellerForm account={account} seller={me.seller} onSaved={onSaved} />} />
      <Route path="*" element={<Navigate to={sellerBase} replace />} />
    </Routes>
  )
}

function WarehousePages({ warehouse, account, onSaved }: { warehouse: WarehouseDto; account: AccountDto; onSaved: () => Promise<unknown> }) {
  const isApproved = warehouse.approvalStatus === 'approved'
  const page = (path: string, needs: Permission, element: React.ReactNode) => can(warehouse.role, needs) && <Route key={path} path={path} element={element} />
  return (
    <div className="space-y-6">
      {isApproved && !warehouse.isActive && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">An admin has switched this warehouse off. New sellers cannot find it. The goods that are here are handled as before.</p>}
      <Routes>
        <Route index element={isApproved ? <BoardPage warehouse={warehouse} /> : <Waiting warehouse={warehouse} onCheck={onSaved} />} />
        {isApproved && [
          page('arrivals', 'floor', <ArrivalsPage warehouse={warehouse} />), page('orders', 'view', <WarehouseOrdersPage warehouse={warehouse} />), page('picking', 'floor', <PickingPage warehouse={warehouse} />),
          page('dispatch', 'dispatch', <DispatchPage warehouse={warehouse} />), page('stock', 'view', <WarehouseStockPage warehouse={warehouse} />), page('contracts', 'manage', <WarehouseContractsPage warehouse={warehouse} />),
          page('returns', 'floor', <ReturnsPage warehouse={warehouse} />), page('loads', 'floor', <LoadsPage warehouse={warehouse} />), page('jobs', 'floor', <JobsPage warehouse={warehouse} />), page('counts', 'floor', <CountsPage warehouse={warehouse} />),
          page('shelves', 'floor', <ShelvesPage warehouse={warehouse} />), page('cold', 'view', <ColdPage warehouse={warehouse} />), page('invoices', 'manage', <WarehouseInvoicesPage warehouse={warehouse} />),
        ]}
        {page('places', 'view', <PlacesPage warehouse={warehouse} />)}
        {page('staff', 'manage', <StaffPage warehouse={warehouse} />)}
        {page('details', 'view', <WarehouseForm warehouse={warehouse} phone={account.phone} onSaved={onSaved} />)}
        <Route path="*" element={<Navigate to={warehouseBase(warehouse.id)} replace />} />
      </Routes>
    </div>
  )
}

function WarehouseInvoicesPage({ warehouse }: { warehouse: WarehouseDto }) {
  const api = useWarehouseApi(warehouse.id)
  const load = useCallback(() => api('/invoices', z.array(invoiceSchema)), [api])
  const loadOne = useCallback((id: string) => api(`/invoices/${id}`, invoiceDetailSchema), [api])
  return <InvoiceList load={load} loadOne={loadOne} note="Made by itself when a month is over, from the work that was done. A paid invoice is on your balance." />
}

/** Not open yet: it waits for an admin, or was refused with a reason. */
function Waiting({ warehouse, onCheck }: { warehouse: WarehouseDto; onCheck: () => Promise<unknown> }) {
  const isRejected = warehouse.approvalStatus === 'rejected'
  return (
    <Panel title={isRejected ? 'Not approved' : 'We are checking your warehouse'} action={<button type="button" className={plainButton} onClick={() => void onCheck()}><PackageCheck className="size-4" /> Check again</button>}>
      <p className="text-sm text-slate-600">
        {isRejected ? `${warehouse.rejectionReason} Change the details to send it again.` : 'Sellers find it once an admin approves it. The papers of your business are sent in the Infinity Vendor app, under Warehousing. You can add zones, bins and staff now.'}
      </p>
    </Panel>
  )
}
