import { useState } from 'react'
import { z } from 'zod'
import { b2bAdminProductSchema, type B2bAdminProduct, type B2bCategory } from '@shared/contracts/b2b'
import { ActionError, Cell, PillTabs, rowButton, SearchBox, smallButton, smallControl, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, tell } from './api'
import { fetchCategories } from './Catalog'
import { Fact, ReasonWindow, ReviewPill, reviewTabs } from './parts'

const fetchAll = async () => {
  const [products, categories] = await Promise.all([api('/products', z.array(b2bAdminProductSchema)), fetchCategories()])
  return { products, categories }
}
export function ProductsPage() {
  const state = useLoad(fetchAll)
  return <LoadState {...state}>{(data) => <Products {...data} reload={state.reload} />}</LoadState>
}

function Products({ products, categories, reload }: { products: B2bAdminProduct[]; categories: B2bCategory[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [tab, setTab] = useState<(typeof reviewTabs)[number]['value']>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string>()
  const [refusing, setRefusing] = useState<B2bAdminProduct>()
  const open = products.find(({ id }) => id === openId)
  const rows = products.filter((p) => (tab === 'all' || p.status === tab) && has(query, p.name, p.brand, p.supplier.name, p.hsn))
  const { shown, pager } = usePager(rows)
  const decide = (p: B2bAdminProduct, approve: boolean, reason = '') =>
    run(async () => {
      await tell(`/products/${p.id}/decision`, { approve, reason })
      await reload()
      setRefusing(undefined)
      setOpenId(undefined)
    })
  const store = (p: B2bAdminProduct, patch: { isFeatured?: boolean; categoryId?: string }) =>
    run(async () => {
      await tell(`/products/${p.id}`, { isFeatured: p.isFeatured, categoryId: p.categoryId, ...patch }, 'PUT')
      await reload()
    })
  const buttons = (p: B2bAdminProduct) => (
    <>
      {p.status !== 'approved' && <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={() => void decide(p, true)}>Approve</button>}
      {p.status !== 'rejected' && <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={() => setRefusing(p)}>{p.status === 'approved' ? 'Take off' : 'Refuse'}</button>}
    </>
  )
  return (
    <div className="space-y-6">
      <Toolbar note="What suppliers sell. Buyers see approved products only. For medical supplies, check first that this supplier may sell them.">
        <SearchBox label="Product, supplier or HSN" value={query} onChange={setQuery} />
        <PillTabs value={tab} onChange={setTab} tabs={reviewTabs.map((t) => ({ ...t, count: t.value === 'all' ? products.length : products.filter((p) => p.status === t.value).length }))} />
      </Toolbar>
      {!refusing && !open && <ActionError error={error} />}
      <TableCard columns={['Product', 'Supplier', 'Price', 'Minimum', 'Stock', 'Featured', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No products here" footer={pager}>
        {shown.map((p) => (
          <tr key={p.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={p.images[0] ?? ''} name={p.name} />
                <div><p className="font-medium text-slate-900">{p.name}</p><p className="text-xs text-slate-500">{p.categoryName}</p></div>
              </div>
            </Cell>
            <Cell>{p.supplier.name}</Cell>
            <Cell>{rupees(p.pricePaise)} / {p.unit}</Cell>
            <Cell>{p.moq.toLocaleString('en-IN')}</Cell>
            <Cell className={p.stock < p.moq ? 'text-rose-600' : ''}>{p.stock.toLocaleString('en-IN')}</Cell>
            <Cell><Switch on={p.isFeatured} label={`${p.name} is featured`} disabled={busy} onChange={(isFeatured) => void store(p, { isFeatured })} /></Cell>
            <Cell><ReviewPill status={p.status} />{!p.isActive && <p className="mt-1 text-xs text-slate-500">Hidden by supplier</p>}</Cell>
            <Cell><div className="flex justify-end gap-2"><button type="button" className={smallButton} onClick={() => setOpenId(p.id)}>View</button>{buttons(p)}</div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && !refusing && (
        <Window wide title={open.name} note={open.supplier.name} onClose={() => setOpenId(undefined)}>
          {open.images.length > 0 && <div className="flex flex-wrap gap-3">{open.images.map((image) => <img key={image} src={photoUrl(image)} alt="" className="size-32 rounded-2xl border border-slate-200 object-cover" />)}</div>}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Fact label="Category">
              <select aria-label="Category" className={smallControl} disabled={busy} value={open.categoryId} onChange={(e) => void store(open, { categoryId: e.target.value })}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Fact>
            <Fact label="Brand">{open.brand}</Fact>
            <Fact label="GST and HSN">{`${open.gstPercent}%, ${open.hsn}`}</Fact>
            <Fact label="Minimum order">{`${open.moq} ${open.unit}`}</Fact>
            <Fact label="Stock">{`${open.stock} ${open.unit}`}</Fact>
            <Fact label="Dispatched in">{`${open.leadDays} days`}</Fact>
            <Fact label="Prices">
              <p>{`From ${open.moq}: ${rupees(open.pricePaise)}`}</p>
              {open.tiers.map((t) => <p key={t.minQuantity}>{`From ${t.minQuantity}: ${rupees(t.pricePaise)}`}</p>)}
            </Fact>
            {open.specs.map((s) => <Fact key={s.label} label={s.label}>{s.value}</Fact>)}
          </div>
          <Fact label="Description"><p className="whitespace-pre-wrap">{open.description}</p></Fact>
          {open.rejectionReason && <Fact label="Reason of the refusal">{open.rejectionReason}</Fact>}
          <div className="flex gap-2">{buttons(open)}</div>
          <ActionError error={error} />
        </Window>
      )}
      {refusing && <ReasonWindow title={`Refuse ${refusing.name}`} submit="Refuse" busy={busy} error={error} onClose={() => setRefusing(undefined)} onSend={(reason) => void decide(refusing, false, reason)} />}
    </div>
  )
}
