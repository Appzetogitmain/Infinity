import { useCallback, useState } from 'react'
import { z } from 'zod'
import { saleKinds, saleSchema, saleStates, type SaleDto, type SaleKind, type SaleState } from '@shared/contracts/beauty'
import { rupees, words } from '../../../admin/kit'
import { ActionError, box, Cell, control, Field, Pill, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, saleTone, when } from './api'

const listSchema = z.array(saleSchema)
const LIMIT = 200
const kindNames: Record<SaleKind, string> = { plan: 'Package', product: 'Products', course: 'Course' }

/** What customers bought besides visits. */
export function SalesPage() {
  const [kind, setKind] = useState<SaleKind | ''>('')
  const [status, setStatus] = useState<SaleState | ''>('')
  const query = new URLSearchParams({ limit: String(LIMIT) })
  if (kind) query.set('kind', kind)
  if (status) query.set('status', status)
  const path = `/sales?${query.toString()}`
  const state = useLoad(useCallback(() => api(path, listSchema), [path]))
  return (
    <div className="space-y-6">
      <Toolbar note={`At most ${LIMIT} orders are shown, the newest first.`}>
        <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as SaleKind | '')} className={control}>
          <option value="">Every kind</option>
          {saleKinds.map((one) => <option key={one} value={one}>{kindNames[one]}</option>)}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as SaleState | '')} className={control}>
          <option value="">Every status</option>
          {saleStates.map((one) => <option key={one} value={one}>{words(one)}</option>)}
        </select>
      </Toolbar>
      <LoadState {...state}>{(sales) => <List sales={sales} onDone={state.reload} />}</LoadState>
    </div>
  )
}

function List({ sales, onDone }: { sales: SaleDto[]; onDone: () => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const query = search.trim().toLowerCase()
  const rows = sales.filter(({ number, name, salon, customer }) => `${number} ${name} ${salon.name} ${customer.name} ${customer.phone}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = sales.find(({ id }) => id === openId)
  return (
    <div className="space-y-4">
      <SearchBox label="Search by number, name, salon or customer" value={search} onChange={setSearch} />
      <TableCard columns={['Order', 'Bought', 'Kind', 'Name', 'Salon', 'Customer', 'Total', 'Status', 'Action']} isEmpty={!rows.length} empty="No orders found" footer={pager}>
        {shown.map((sale) => (
          <tr key={sale.id}>
            <Cell className="font-semibold">#{sale.number}</Cell>
            <Cell className="whitespace-nowrap">{when(sale.createdAt)}</Cell>
            <Cell>{kindNames[sale.kind]}</Cell>
            <Cell>{sale.name}</Cell>
            <Cell>{sale.salon.name}</Cell>
            <Cell>{sale.customer.name || 'Customer'}<br /><span className="text-xs text-slate-500">{sale.customer.phone}</span></Cell>
            <Cell>{rupees(sale.totalPaise)}</Cell>
            <Cell><Pill tone={saleTone(sale.status)}>{words(sale.status)}</Pill></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(sale.id)}>View</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Details sale={open} onClose={() => setOpenId(undefined)} onDone={onDone} />}
    </div>
  )
}

function Details({ sale, onClose, onDone }: { sale: SaleDto; onClose: () => void; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState('')
  const { run, busy, error } = useAction()
  const isOpen = !['completed', 'expired', 'cancelled'].includes(sale.status)
  const cancel = () =>
    run(async () => {
      await api(`/sales/${sale.id}/cancel`, saleSchema, { method: 'POST', body: { reason: reason.trim() } })
      await onDone()
      onClose()
    })
  return (
    <Window
      title={`Order #${sale.number}`}
      note={`${kindNames[sale.kind]} · ${sale.salon.name}`}
      onClose={onClose}
      {...(isOpen ? { isBlocked: busy || reason.trim().length < 3, onSubmit: () => void cancel(), submit: 'Cancel this order' } : {})}
    >
      <p><Pill tone={saleTone(sale.status)}>{words(sale.status)}</Pill> {sale.reason}</p>
      <p>{sale.customer.name || 'Customer'} {sale.customer.phone}</p>
      <ul>{sale.lines.map((line) => <li key={line.name}>{line.quantity} × {line.name}, {rupees(line.pricePaise)}</li>)}</ul>
      {sale.sessions.length > 0 && (
        <ul>
          {sale.sessions.map((session) => (
            <li key={`${session.serviceId} ${session.optionId}`}>{session.name} ({session.option}): {session.left} left, {session.booked} booked, {session.used} used</li>
          ))}
        </ul>
      )}
      {sale.delivery && (
        <>
          <p>Home delivery ({sale.delivery.distanceKm} km, {rupees(sale.delivery.feePaise)}): {[sale.delivery.address.line, sale.delivery.address.landmark, sale.delivery.address.city, sale.delivery.address.pincode].filter(Boolean).join(', ')}</p>
          <p>Delivery partner: {sale.delivery.rider ? `${sale.delivery.rider.name} ${sale.delivery.rider.phone} ${sale.delivery.rider.vehicleNumber}` : 'nobody yet'}</p>
        </>
      )}
      {sale.startsAt && <p>Starts {when(sale.startsAt)}</p>}
      {sale.expiresAt && <p>Ends {when(sale.expiresAt)}</p>}
      <p>Total {rupees(sale.totalPaise)}{sale.couponPaise > 0 && ` after coupon ${sale.couponCode} (${rupees(sale.couponPaise)})`} · Paid {rupees(sale.paidPaise)} · Refunded {rupees(sale.refundPaise)}</p>
      {isOpen && (
        <Field label="Reason to cancel" note={sale.kind === 'plan' ? 'The customer gets back the visits that are not used.' : 'The customer gets back everything that was paid.'}>
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      <ActionError error={error} />
    </Window>
  )
}
