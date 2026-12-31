import { useState } from 'react'
import { Boxes, IndianRupee, ShoppingCart } from 'lucide-react'
import { z } from 'zod'
import { b2bAdminBuyerSchema, b2bAdminSupplierSchema, stateName, type B2bAdminBuyer, type B2bAdminProduct, type B2bAdminSupplier, type B2bSupplierRules } from '@shared/contracts/b2b'
import { ActionError, Cell, Pill, PillTabs, rowButton, SearchBox, smallButton, StatCards, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, tell, when } from './api'
import { Fact, ReasonWindow, ReviewPill, reviewTabs } from './parts'
import { fetchProducts } from './Products'

const fetchBuyers = () => api('/buyers', z.array(b2bAdminBuyerSchema))
export function BuyersPage() {
  const state = useLoad(fetchBuyers)
  return <LoadState {...state}>{(buyers) => <Buyers buyers={buyers} reload={state.reload} />}</LoadState>
}

function Buyers({ buyers, reload }: { buyers: B2bAdminBuyer[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<(typeof reviewTabs)[number]['value']>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<B2bAdminBuyer>()
  const [refusing, setRefusing] = useState<B2bAdminBuyer>()
  const rows = buyers.filter((b) => (tab === 'all' || b.status === tab) && has(query, b.companyName, b.gstin, b.phone, b.contactName))
  const { shown, pager } = usePager(rows)
  const decide = (buyer: B2bAdminBuyer, approve: boolean, reason = '') =>
    run(async () => {
      await tell(`/buyers/${buyer.accountId}/decision`, { approve, reason })
      await reload()
      setOpen(undefined)
      setRefusing(undefined)
    })
  return (
    <div className="space-y-6">
      <Toolbar note="Businesses that registered to buy. Check the GST number on the GST portal before you approve one.">
        <SearchBox label="Company, GST or phone" value={query} onChange={setQuery} />
        <PillTabs value={tab} onChange={setTab} tabs={reviewTabs.map((t) => ({ ...t, count: t.value === 'all' ? buyers.length : buyers.filter((b) => b.status === t.value).length }))} />
      </Toolbar>
      {!refusing && !open && <ActionError error={error} />}
      <TableCard columns={['Company', 'GST number', 'Contact', 'City', 'Orders', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No buyers here" footer={pager}>
        {shown.map((b) => (
          <tr key={b.accountId} className="hover:bg-slate-50/80">
            <Cell><p className="font-medium text-slate-900">{b.companyName}</p><p className="text-xs text-slate-500">{b.businessType}</p></Cell>
            <Cell>{b.gstin}</Cell>
            <Cell><p>{b.contactName}</p><p className="text-xs text-slate-500">{b.phone}</p></Cell>
            <Cell>{b.address.city}</Cell>
            <Cell>{b.orders}</Cell>
            <Cell><ReviewPill status={b.status} /></Cell>
            <Cell>
              <div className="flex justify-end gap-2">
                <button type="button" className={smallButton} onClick={() => setOpen(b)}>View</button>
                {b.status !== 'approved' && <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={() => void decide(b, true)}>Approve</button>}
                {b.status !== 'rejected' && <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={() => setRefusing(b)}>{b.status === 'approved' ? 'Block' : 'Refuse'}</button>}
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.companyName} onClose={() => setOpen(undefined)}>
          <div className="grid grid-cols-2 gap-4">
            <Fact label="Status"><ReviewPill status={open.status} /></Fact>
            <Fact label="Kind of business">{open.businessType}</Fact>
            <Fact label="GST number">{open.gstin}</Fact>
            <Fact label="Registered">{when(open.createdAt)}</Fact>
            <Fact label="Contact">{open.contactName}</Fact>
            <Fact label="Phone">{open.phone}</Fact>
            <Fact label="Email">{open.email}</Fact>
            <Fact label="Address">{`${open.address.line}, ${open.address.city}, ${stateName(open.address.stateCode)} ${open.address.pincode}`}</Fact>
            {open.rejectionReason && <Fact label="Reason of the refusal">{open.rejectionReason}</Fact>}
          </div>
        </Window>
      )}
      {refusing && <ReasonWindow title={`Refuse ${refusing.companyName}`} submit="Refuse" busy={busy} error={error} onClose={() => setRefusing(undefined)} onSend={(reason) => void decide(refusing, false, reason)} />}
    </div>
  )
}

/* ---------- Suppliers ---------- */

const fetchSuppliers = async () => {
  const [suppliers, products] = await Promise.all([api('/suppliers', z.array(b2bAdminSupplierSchema)), fetchProducts()])
  return { suppliers, products }
}
export function SuppliersPage() {
  const state = useLoad(fetchSuppliers)
  return <LoadState {...state}>{(data) => <Suppliers {...data} reload={state.reload} />}</LoadState>
}

function Suppliers({ suppliers, products, reload }: { suppliers: B2bAdminSupplier[]; products: B2bAdminProduct[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<B2bAdminSupplier>()
  const goods = products.filter((p) => p.supplier.id === open?.id)
  const rows = suppliers.filter((s) => has(query, s.name, s.city, s.phone, s.gstin))
  const { shown, pager } = usePager(rows)
  const store = (s: B2bAdminSupplier, patch: Partial<B2bSupplierRules>) =>
    run(async () => {
      await tell(`/suppliers/${s.id}`, { isActive: s.isActive, isFeatured: s.isFeatured, ...patch }, 'PUT')
      await reload()
    })
  return (
    <div className="space-y-6">
      <Toolbar note="Suppliers whose papers were approved under Verification. One shows here after they first open B2B in the Vendor app.">
        <SearchBox label="Name, city, GST or phone" value={query} onChange={setQuery} />
      </Toolbar>
      <ActionError error={error} />
      <TableCard columns={['Supplier', 'GST number', 'Phone', 'Bought from us', 'Sold to buyers', 'Orders', 'Rating', 'Featured', 'Active', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No suppliers yet" footer={pager}>
        {shown.map((s) => (
          <tr key={s.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={s.logo} name={s.name} />
                <div><p className="font-medium text-slate-900">{s.name}</p>{s.isComplete ? <p className="text-xs text-slate-500">{s.city}</p> : <Pill tone="amber">Profile not complete</Pill>}</div>
              </div>
            </Cell>
            <Cell>{s.gstin || '—'}</Cell>
            <Cell>{s.phone}</Cell>
            <Cell>{rupees(s.boughtPaise)}</Cell>
            <Cell className="font-medium">{rupees(s.soldPaise)}</Cell>
            <Cell>{s.orders}</Cell>
            <Cell>{s.ratingCount ? `${s.rating} (${s.ratingCount})` : '—'}</Cell>
            <Cell><Switch on={s.isFeatured} label={`${s.name} is featured`} disabled={busy} onChange={(isFeatured) => void store(s, { isFeatured })} /></Cell>
            <Cell><Switch on={s.isActive} label={`${s.name} is active`} disabled={busy} onChange={(isActive) => void store(s, { isActive })} /></Cell>
            <Cell><div className="flex justify-end"><button type="button" className={smallButton} onClick={() => setOpen(s)}>Sales</button></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window wide title={open.name} note="What this supplier bought from Infinity, sold and still has." onClose={() => setOpen(undefined)}>
          <StatCards
            stats={[
              { label: 'Bought from us', value: rupees(open.boughtPaise), note: 'With GST', icon: Boxes },
              { label: 'Sold to buyers', value: rupees(open.soldPaise), note: 'Paid orders, with GST', icon: IndianRupee, tone: 'green' },
              { label: 'Orders of buyers', value: open.orders, icon: ShoppingCart, tone: 'violet' },
            ]}
          />
          <TableCard columns={['Product', 'Bought', 'Sold', 'Left', 'Sells at', 'Minimum']} isEmpty={!goods.length} empty="No goods yet">
            {goods.map((p) => (
              <tr key={p.id}>
                <Cell className="font-medium text-slate-900">{p.name}</Cell>
                <Cell>{p.boughtCount.toLocaleString('en-IN')} {p.unit}</Cell>
                <Cell>{p.soldCount.toLocaleString('en-IN')}</Cell>
                <Cell>{p.stock.toLocaleString('en-IN')}</Cell>
                <Cell>{rupees(p.pricePaise)}</Cell>
                <Cell>{p.moq.toLocaleString('en-IN')}</Cell>
              </tr>
            ))}
          </TableCard>
          <p className="text-xs text-slate-500">Sold counts completed orders. Goods in running orders have left the stock already.</p>
        </Window>
      )}
    </div>
  )
}
