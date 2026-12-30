import { useCallback, useState } from 'react'
import { z } from 'zod'
import { beautyPaymentSchema, type BeautyPaymentDto, type paymentViews } from '@shared/contracts/beauty/admin'
import { rupees, words } from '../../../admin/kit'
import { Cell, Pill, SearchBox, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'

const listSchema = z.array(beautyPaymentSchema)
const kinds: Record<BeautyPaymentDto['kind'], string> = { visit: 'Visit', plan: 'Package', product: 'Products', course: 'Course' }

const paymentsPage = (view: (typeof paymentViews)[number], note: string) => {
  const path = `/payments?view=${view}`
  return function PaymentsPage() {
    const state = useLoad(useCallback(() => api(path, listSchema), []))
    return <LoadState {...state}>{(rows) => <List rows={rows} note={note} />}</LoadState>
  }
}
export const AllPaymentsPage = paymentsPage('all', 'The newest 500 visits and orders that were paid, online or at the salon.')
export const SalonPaymentsPage = paymentsPage('salon', 'Money taken at the salon, or by a captain at the door. The commission is taken from the balance of the salon.')
export const RefundsPage = paymentsPage('refunded', 'Refunds go to the wallet of the customer by themselves.')

function List({ rows, note }: { rows: BeautyPaymentDto[]; note: string }) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const found = rows.filter(({ number, salon, customer, phone }) => `${number} ${salon} ${customer} ${phone}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <Toolbar note={note}><SearchBox label="Search by number, salon or customer" value={search} onChange={setSearch} /></Toolbar>
      <TableCard
        columns={['Number', 'Booked', 'For', 'Salon', 'Customer', 'Total', 'Online or wallet', 'At the salon', 'Refund', 'Commission', 'Status']}
        isEmpty={!found.length} empty="No payments found" footer={pager}
      >
        {shown.map((row) => (
          <tr key={row.id}>
            <Cell className="font-semibold">#{row.number}</Cell>
            <Cell className="whitespace-nowrap">{when(row.createdAt)}</Cell>
            <Cell>{kinds[row.kind]}</Cell>
            <Cell>{row.salon}</Cell>
            <Cell>{row.customer || 'Customer'}<br /><span className="text-xs text-slate-500">{row.phone}</span></Cell>
            <Cell>{rupees(row.totalPaise)}{row.couponPaise > 0 && <><br /><span className="text-xs text-slate-500">Coupon {rupees(row.couponPaise)}</span></>}</Cell>
            <Cell>{rupees(row.onlinePaise)}</Cell>
            <Cell>{rupees(row.collectedPaise)}{row.collectedBy && <><br /><span className="text-xs text-slate-500">{words(row.collectedBy)}</span></>}</Cell>
            <Cell className={row.refundPaise ? 'text-rose-600' : ''}>{rupees(row.refundPaise)}</Cell>
            <Cell>{rupees(row.commissionPaise)}</Cell>
            <Cell><Pill tone={row.status === 'completed' ? 'green' : ['cancelled', 'declined', 'expired', 'no_show'].includes(row.status) ? 'red' : 'blue'}>{words(row.status)}</Pill></Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}
