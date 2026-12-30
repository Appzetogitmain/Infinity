import { useCallback, useState } from 'react'
import { z } from 'zod'
import { healthPaymentSchema, type HealthPaymentDto, type paymentViews } from '@shared/contracts/healthcare/admin'
import { rupees, words } from '../../../admin/kit'
import { Cell, Pill, SearchBox, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, stateTone, when } from './api'

const listSchema = z.array(healthPaymentSchema)

const paymentsPage = (view: (typeof paymentViews)[number], note: string) => {
  const path = `/payments?view=${view}`
  return function PaymentsPage() {
    const state = useLoad(useCallback(() => api(path, listSchema), []))
    return <LoadState {...state}>{(rows) => <List rows={rows} note={note} />}</LoadState>
  }
}
export const AllPaymentsPage = paymentsPage('all', 'The newest 500 appointments that were paid, online or at the clinic. Every look at this page is in the audit log.')
export const ClinicPaymentsPage = paymentsPage('clinic', 'Money taken by the clinic. The commission is taken from the balance of its owner.')
export const RefundsPage = paymentsPage('refunded', 'Refunds go to the wallet of the customer by themselves.')

function List({ rows, note }: { rows: HealthPaymentDto[]; note: string }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const found = rows.filter(({ number, place, customer, phone }) => `${number} ${place} ${customer} ${phone}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <Toolbar note={note}><SearchBox label="Search by number, clinic or customer" value={search} onChange={setSearch} /></Toolbar>
      <TableCard
        columns={['Number', 'Booked', 'Clinic', 'Customer', 'Total', 'Online or wallet', 'At the clinic', 'Refund', 'Commission', 'Status']}
        isEmpty={!found.length} empty="No payments found" footer={pager}
      >
        {shown.map((row) => (
          <tr key={row.id}>
            <Cell className="font-semibold">#{row.number}</Cell>
            <Cell className="whitespace-nowrap">{when(row.createdAt)}</Cell>
            <Cell>{row.place}</Cell>
            <Cell>{row.customer || 'Customer'}<br /><span className="text-xs text-slate-500">{row.phone}</span></Cell>
            <Cell>{rupees(row.totalPaise)}{row.couponPaise > 0 && <><br /><span className="text-xs text-slate-500">Coupon {rupees(row.couponPaise)}</span></>}</Cell>
            <Cell>{rupees(row.onlinePaise)}</Cell>
            <Cell>{rupees(row.collectedPaise)}{row.collectedBy && <><br /><span className="text-xs text-slate-500">{words(row.collectedBy)}</span></>}</Cell>
            <Cell className={row.refundPaise ? 'text-rose-600' : ''}>{rupees(row.refundPaise)}</Cell>
            <Cell>{rupees(row.commissionPaise)}</Cell>
            <Cell><Pill tone={stateTone(row.status)}>{words(row.status)}</Pill></Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}
