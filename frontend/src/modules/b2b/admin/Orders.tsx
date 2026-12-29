import { useState } from 'react'
import { z } from 'zod'
import { b2bAdminOrderSchema, b2bOrderStateNames, b2bOrderStates, isSameState, stateName, type B2bAdminOrder } from '@shared/contracts/b2b'
import { downloadCsv } from '../../../admin/exports'
import { ActionError, Cell, ExportButton, Pill, rowButton, SearchBox, smallButton, smallControl, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, when } from './api'
import { Fact, OrderPill, ReasonWindow } from './parts'

const fetchOrders = () => api('/orders', z.array(b2bAdminOrderSchema))
type Show = { orders: B2bAdminOrder[]; reload: () => Promise<unknown> }

function Loaded({ children }: { children: (props: Show) => React.ReactNode }) {
  const state = useLoad(fetchOrders)
  return <LoadState {...state}>{(orders) => <>{children({ orders, reload: state.reload })}</>}</LoadState>
}
export const OrdersPage = () => <Loaded>{(props) => <Orders {...props} />}</Loaded>
export const TransfersPage = () => <Loaded>{(props) => <Transfers {...props} />}</Loaded>
export const InvoicesPage = () => <Loaded>{(props) => <Invoices {...props} />}</Loaded>

function Orders({ orders, reload }: Show) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [openId, setOpenId] = useState<string>()
  const open = orders.find(({ id }) => id === openId)
  const rows = orders.filter((o) => (!status || o.status === status) && has(query, o.number, o.buyer.name, o.supplier.name, o.poReference))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <Toolbar note="The newest 500 purchase orders.">
        <SearchBox label="Order, buyer or supplier" value={query} onChange={setQuery} />
        <select aria-label="Status" className={`${smallControl} h-11`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Every status</option>
          {b2bOrderStates.map((s) => <option key={s} value={s}>{b2bOrderStateNames[s]}</option>)}
        </select>
      </Toolbar>
      <TableCard columns={['Order', 'Buyer', 'Supplier', 'Total', 'Payment', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No purchase orders here" footer={pager}>
        {shown.map((o) => (
          <tr key={o.id} className="hover:bg-slate-50/80">
            <Cell><p className="font-medium text-slate-900">{o.number}</p><p className="text-xs text-slate-500">{when(o.createdAt)}</p>{o.isFromQuote && <Pill tone="violet">From RFQ</Pill>}</Cell>
            <Cell>{o.buyer.name}</Cell>
            <Cell>{o.supplier.name}</Cell>
            <Cell className="font-medium">{rupees(o.bill.totalPaise)}</Cell>
            <Cell>{o.paymentMethod === 'online' ? 'Online' : 'Bank transfer'}<p className="text-xs text-slate-500">{o.isPaid ? 'Paid' : o.transferStatus === 'submitted' ? 'To check' : 'Not paid'}</p></Cell>
            <Cell><OrderPill status={o.status} /></Cell>
            <Cell><div className="flex justify-end"><button type="button" className={smallButton} onClick={() => setOpenId(o.id)}>View</button></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <OrderWindow order={open} reload={reload} onClose={() => setOpenId(undefined)} />}
    </div>
  )
}

function OrderWindow({ order: o, reload, onClose }: { order: B2bAdminOrder; reload: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [to, setTo] = useState<'delivered' | 'cancelled'>()
  const change = (reason: string) =>
    run(async () => {
      await api(`/orders/${o.id}/status`, b2bAdminOrderSchema, { method: 'POST', body: { to, reason } })
      await reload()
      setTo(undefined)
    })
  if (to) {
    const title = to === 'delivered' ? `Mark ${o.number} as delivered` : `Cancel ${o.number}`
    return <ReasonWindow title={title} submit={to === 'delivered' ? 'Delivered: pay the supplier' : o.isPaid ? 'Cancel and refund' : 'Cancel order'} busy={busy} error={error} onClose={() => setTo(undefined)} onSend={(reason) => void change(reason)} />
  }
  return (
    <Window wide title={o.number} note={when(o.createdAt)} onClose={onClose}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Fact label="Status"><OrderPill status={o.status} /></Fact>
        <Fact label="Buyer"><p>{o.buyer.name}</p><p className="text-xs text-slate-500">{o.buyer.gstin} · {o.buyer.phone}</p></Fact>
        <Fact label="Supplier"><p>{o.supplier.name}</p><p className="text-xs text-slate-500">{o.supplier.gstin} · {o.supplier.phone}</p></Fact>
        <Fact label="Deliver to">{`${o.deliverTo.line}, ${o.deliverTo.city}, ${stateName(o.deliverTo.stateCode)} ${o.deliverTo.pincode}`}</Fact>
        <Fact label="Buyer's PO number">{o.poReference}</Fact>
        <Fact label="Payment">{`${o.paymentMethod === 'online' ? 'Online' : 'Bank transfer'}, ${o.isPaid ? 'paid' : 'not paid'}`}{o.transferReference && <p className="text-xs">UTR {o.transferReference}</p>}</Fact>
        <Fact label="Transport">{[o.transport, o.trackingNumber].filter(Boolean).join(' · ')}</Fact>
        <Fact label="Tax invoice">{o.invoiceNumber}</Fact>
        <Fact label="Commission">{rupees(o.commissionPaise)}</Fact>
        {o.note && <Fact label="Note">{o.note}</Fact>}
        {o.cancelReason && <Fact label="Why it ended">{o.cancelReason}</Fact>}
        {o.rating && <Fact label="Rating">{`${o.rating} of 5. ${o.review}`}</Fact>}
      </div>
      <TableCard columns={['Item', 'HSN', 'Quantity', 'Price', 'GST', 'Amount']}>
        {o.bill.lines.map((line) => (
          <tr key={line.productId ?? line.name}>
            <Cell>{line.name}</Cell><Cell>{line.hsn}</Cell><Cell>{line.quantity} {line.unit}</Cell><Cell>{rupees(line.pricePaise)}</Cell><Cell>{line.gstPercent}%</Cell><Cell>{rupees(line.amountPaise)}</Cell>
          </tr>
        ))}
      </TableCard>
      <div className="ml-auto max-w-xs space-y-1">
        {([['Goods', o.bill.goodsPaise], ['Freight', o.bill.freightPaise], ['GST', o.bill.gstPaise], ['Total', o.bill.totalPaise]] as const).map(([label, paise]) => (
          <p key={label} className={`flex justify-between ${label === 'Total' ? 'font-bold' : ''}`}><span>{label}</span><span>{rupees(paise)}</span></p>
        ))}
      </div>
      <Fact label="History">{o.history.map((h) => <p key={h.status + h.at}>{b2bOrderStateNames[h.status as keyof typeof b2bOrderStateNames] ?? h.status} · {when(h.at)}</p>)}</Fact>
      <div className="flex gap-2">
        {o.next.includes('delivered') && <button type="button" className={`${rowButton} bg-emerald-600`} onClick={() => setTo('delivered')}>Mark as delivered</button>}
        {o.next.includes('cancelled') && <button type="button" className={`${rowButton} bg-rose-600`} onClick={() => setTo('cancelled')}>Cancel order</button>}
      </div>
    </Window>
  )
}

function Transfers({ orders, reload }: Show) {
  const { run, busy, error } = useAction()
  const rows = orders.filter((o) => o.transferStatus === 'submitted' && o.status === 'accepted')
  const answer = (o: B2bAdminOrder, received: boolean) => {
    if (!window.confirm(received ? `Did ${rupees(o.bill.totalPaise)} arrive on our bank account? This cannot be undone.` : 'Tell the buyer that the money was not found?')) return
    void run(async () => {
      await api(`/orders/${o.id}/transfer`, b2bAdminOrderSchema, { method: 'POST', body: { received } })
      await reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note="Buyers who say that they sent the money. Look for the reference number on our bank statement before you confirm." />
      <ActionError error={error} />
      <TableCard columns={['Order', 'Buyer', 'Amount', 'Reference (UTR)', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No transfers to check">
        {rows.map((o) => (
          <tr key={o.id}>
            <Cell className="font-medium text-slate-900">{o.number}</Cell>
            <Cell>{o.buyer.name}</Cell>
            <Cell>{rupees(o.bill.totalPaise)}</Cell>
            <Cell>{o.transferReference}</Cell>
            <Cell>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={() => answer(o, true)}>Money received</button>
                <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={() => answer(o, false)}>Not found</button>
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

/** Half and half inside one state, IGST between two. */
const taxOf = (o: B2bAdminOrder) => {
  const half = Math.floor(o.bill.gstPaise / 2)
  return isSameState(o) ? { cgst: half, sgst: o.bill.gstPaise - half, igst: 0 } : { cgst: 0, sgst: 0, igst: o.bill.gstPaise }
}

function Invoices({ orders }: Show) {
  const [query, setQuery] = useState('')
  const rows = orders.filter((o) => o.invoiceNumber && has(query, o.invoiceNumber, o.number, o.buyer.name, o.supplier.name))
  const { shown, pager } = usePager(rows)
  const money = (paise: number) => (paise / 100).toFixed(2)
  const save = () =>
    downloadCsv('b2b-invoices', ['Invoice', 'Date', 'Order', 'Status', 'Supplier', 'Supplier GSTIN', 'Buyer', 'Buyer GSTIN', 'Place of supply', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
      rows.map((o) => {
        const { cgst, sgst, igst } = taxOf(o)
        return [o.invoiceNumber, o.invoiceDate?.slice(0, 10) ?? '', o.number, b2bOrderStateNames[o.status], o.supplier.name, o.supplier.gstin, o.buyer.name, o.buyer.gstin, stateName(o.deliverTo.stateCode), money(o.bill.goodsPaise + o.bill.freightPaise), money(cgst), money(sgst), money(igst), money(o.bill.totalPaise)]
      }))
  return (
    <div className="space-y-6">
      <Toolbar note="A tax invoice gets its number when the supplier dispatches. Each supplier has their own row of numbers for a financial year.">
        <SearchBox label="Invoice, buyer or supplier" value={query} onChange={setQuery} />
        <ExportButton disabled={!rows.length} onClick={save} />
      </Toolbar>
      <TableCard columns={['Invoice', 'Order', 'Supplier', 'Buyer', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total']} isEmpty={!rows.length} empty="No invoices yet" footer={pager}>
        {shown.map((o) => {
          const { cgst, sgst, igst } = taxOf(o)
          return (
            <tr key={o.id}>
              <Cell><p className="font-medium text-slate-900">{o.invoiceNumber}</p><p className="text-xs text-slate-500">{o.invoiceDate && when(o.invoiceDate)}</p></Cell>
              <Cell>{o.number}{o.status === 'cancelled' && <p><Pill tone="red">Cancelled</Pill></p>}</Cell>
              <Cell>{o.supplier.name}<p className="text-xs text-slate-500">{o.supplier.gstin}</p></Cell>
              <Cell>{o.buyer.name}<p className="text-xs text-slate-500">{o.buyer.gstin}</p></Cell>
              <Cell>{rupees(o.bill.goodsPaise + o.bill.freightPaise)}</Cell><Cell>{rupees(cgst)}</Cell><Cell>{rupees(sgst)}</Cell><Cell>{rupees(igst)}</Cell>
              <Cell className="font-medium">{rupees(o.bill.totalPaise)}</Cell>
            </tr>
          )
        })}
      </TableCard>
    </div>
  )
}
