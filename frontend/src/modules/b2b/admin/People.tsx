import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { z } from 'zod'
import { b2bAdminBuyerSchema, b2bAdminSupplierSchema, stateName, type B2bAdminBuyer, type B2bAdminSupplier, type B2bSupplierRules } from '@shared/contracts/b2b'
import { ActionError, box, Cell, Field, IconButton, Pill, PillTabs, rowButton, SearchBox, smallButton, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, tell, when } from './api'
import { Fact, ReasonWindow, ReviewPill, reviewTabs } from './parts'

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

const fetchSuppliers = () => api('/suppliers', z.array(b2bAdminSupplierSchema))
export function SuppliersPage() {
  const state = useLoad(fetchSuppliers)
  return <LoadState {...state}>{(suppliers) => <Suppliers suppliers={suppliers} reload={state.reload} />}</LoadState>
}

function Suppliers({ suppliers, reload }: { suppliers: B2bAdminSupplier[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ supplier: B2bAdminSupplier; percent: string }>()
  const rows = suppliers.filter((s) => has(query, s.name, s.city, s.phone, s.gstin))
  const { shown, pager } = usePager(rows)
  const store = (s: B2bAdminSupplier, patch: Partial<B2bSupplierRules>) =>
    run(async () => {
      await tell(`/suppliers/${s.id}`, { isActive: s.isActive, isFeatured: s.isFeatured, commissionPercent: s.commissionPercent, ...patch }, 'PUT')
      await reload()
      setOpen(undefined)
    })
  return (
    <div className="space-y-6">
      <Toolbar note="Suppliers whose papers were approved under Verification. One shows here after they first open B2B in the Vendor app.">
        <SearchBox label="Name, city, GST or phone" value={query} onChange={setQuery} />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard columns={['Supplier', 'GST number', 'Phone', 'Products', 'Orders', 'Rating', 'Commission', 'Featured', 'Active', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No suppliers yet" footer={pager}>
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
            <Cell>{s.productCount}</Cell>
            <Cell>{s.orders}</Cell>
            <Cell>{s.ratingCount ? `${s.rating} (${s.ratingCount})` : '—'}</Cell>
            <Cell>{s.commissionPercent === null ? 'Standard' : `${s.commissionPercent}%`}</Cell>
            <Cell><Switch on={s.isFeatured} label={`${s.name} is featured`} disabled={busy} onChange={(isFeatured) => void store(s, { isFeatured })} /></Cell>
            <Cell><Switch on={s.isActive} label={`${s.name} is active`} disabled={busy} onChange={(isActive) => void store(s, { isActive })} /></Cell>
            <Cell><div className="flex justify-end"><IconButton icon={Pencil} label={`Commission of ${s.name}`} onClick={() => setOpen({ supplier: s, percent: s.commissionPercent?.toString() ?? '' })} /></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={`Commission of ${open.supplier.name}`} onClose={() => setOpen(undefined)} onSubmit={() => void store(open.supplier, { commissionPercent: open.percent === '' ? null : Number(open.percent) })} isBlocked={busy}>
          <Field label="Commission in percent" note="Leave it empty for the standard one in Settings. It counts for new orders.">
            <input className={box} type="number" min={0} max={50} step="0.1" value={open.percent} onChange={(e) => setOpen({ ...open, percent: e.target.value })} />
          </Field>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
