import { useCallback, useState } from 'react'
import { BadgePercent, CheckCircle, Clock, HandCoins, IndianRupee, Loader, PackageCheck, PackageX, Receipt, ShoppingBag, Store, Truck } from 'lucide-react'
import { z } from 'zod'
import type { Bill } from '@shared/contracts/grocery'
import { sellerSalesSchema, statusCountsSchema, type SellerSales } from '@shared/contracts/grocery/admin-desk'
import { groceryReportSchema, type SalesSums } from '@shared/contracts/grocery/reports'
import { control, Field, StatCards, Thumb, type Stat } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { Filters, isCancelled, joinQuery, queryOf, StatusPill, statusLabel, StoreSelect, useNewest } from './desk'
import { base, OrderTable, type OrderColumn } from './OrderTable'
import { amount, api, dateTime, Note, rupees, Table, type Column } from './parts'
import { usePeriod } from './period'

export { TaxReportPage } from './TaxReport'

/** A money column from a line of the order's bill. */
const bill = (label: string, paise: (bill: Bill) => number): OrderColumn => amount(label, (o) => paise(o.bill))
const columns: OrderColumn[] = [
  { ...base.number, label: 'Order Id' },
  base.store,
  base.customerName,
  bill('Total Item Amount', (b) => b.itemsPaise),
  bill('Vat/Tax', (b) => b.gstPaise + b.platformFeeGstPaise),
  bill('Delivery Charge', (b) => b.deliveryPaise),
  bill('Platform Fee', (b) => b.platformFeePaise),
  bill('Coupon Discount', (b) => b.discountPaise),
  bill('Order Amount', (b) => b.totalPaise),
  { label: 'Status', show: (o) => <StatusPill status={o.status} />, text: (o) => statusLabel(o.status) },
]

/** The filters that the order and the transaction report share. */
function useReportFilters() {
  const [storeId, setStoreId] = useState('')
  const period = usePeriod()
  const card = (
    <Filters
      onReset={() => {
        setStoreId('')
        period.reset()
      }}
    >
      <StoreSelect value={storeId} onChange={setStoreId} />
      {period.select}
      {period.picker}
    </Filters>
  )
  return { card, storeId, days: period.query, query: joinQuery(queryOf({ storeId }), period.query) }
}

/* ---------- Transactions ---------- */

const noSales: SalesSums = {
  orders: 0, units: 0, itemsPaise: 0, gstPaise: 0, deliveryPaise: 0, waivedDeliveryPaise: 0, platformFeePaise: 0,
  platformFeeGstPaise: 0, roundOffPaise: 0, discountPaise: 0, totalPaise: 0, commissionPaise: 0,
}
const transactionStats = (sums: SalesSums): Stat[] => [
  { label: 'Completed Transaction', value: rupees(sums.totalPaise), note: `${sums.orders.toLocaleString('en-IN')} delivered orders`, icon: CheckCircle, tone: 'green' },
  { label: 'Admin Earning', value: rupees(sums.commissionPaise + sums.platformFeePaise), note: 'Commission and platform fee', icon: BadgePercent, tone: 'blue' },
  { label: 'Seller Earning', value: rupees(sums.itemsPaise - sums.commissionPaise), note: 'Items without the commission', icon: Store, tone: 'violet' },
  { label: 'Delivery Charge', value: rupees(sums.deliveryPaise), note: 'Paid by customers', icon: Truck, tone: 'amber' },
]

export function TransactionReportPage() {
  const { card, storeId, days, query } = useReportFilters()
  const fetchReport = useCallback(() => api(`/report?${days}`, groceryReportSchema), [days])
  const state = useNewest(fetchReport)
  return (
    <>
      {card}
      <LoadState {...state}>
        {({ stores, totals }) => <StatCards stats={transactionStats(storeId ? (stores.find((store) => store.id === storeId) ?? noSales) : totals)} />}
      </LoadState>
      <OrderTable list="all" filters={query} columns={columns} file="grocery-transaction-report" note="Every order. The cards count only the delivered ones." />
    </>
  )
}

/* ---------- Orders ---------- */

const groups: { label: string; holds: (status: string) => boolean; icon: Stat['icon']; tone: Stat['tone'] }[] = [
  { label: 'Pending', holds: (s) => s === 'created', icon: Clock, tone: 'blue' },
  { label: 'Accepted', holds: (s) => s === 'confirmed', icon: PackageCheck, tone: 'green' },
  { label: 'Processing', holds: (s) => ['preparing', 'ready_for_pickup', 'reached_pickup'].includes(s), icon: Loader, tone: 'amber' },
  { label: 'On the way', holds: (s) => s === 'picked_up' || s === 'reached_drop', icon: Truck, tone: 'violet' },
  { label: 'Delivered', holds: (s) => s === 'delivered', icon: ShoppingBag, tone: 'green' },
  { label: 'Cancelled', holds: isCancelled, icon: PackageX, tone: 'red' },
]

export function OrderReportPage() {
  const { card, query } = useReportFilters()
  const fetchCounts = useCallback(() => api(`/report/statuses?${query}`, statusCountsSchema), [query])
  const state = useNewest(fetchCounts)
  return (
    <>
      {card}
      <LoadState {...state}>
        {(byStatus) => (
          <StatCards
            stats={groups.map(({ holds, ...group }) => ({
              ...group,
              value: Object.entries(byStatus).reduce((sum, [status, orders]) => sum + (holds(status) ? orders : 0), 0),
            }))}
          />
        )}
      </LoadState>
      <OrderTable list="all" filters={query} columns={[base.number, base.date, ...columns.slice(1)]} size={25} file="grocery-order-report" note="Every order placed in this time." />
    </>
  )
}

/* ---------- Sellers ---------- */

const sellerColumns: Column<SellerSales>[] = [
  {
    label: 'Seller Name',
    show: (s) => (
      <span className="flex items-center gap-3 font-medium text-slate-900">
        <Thumb src={s.image} name={s.name} className="size-9" /> {s.name}
      </span>
    ),
    text: (s) => s.name,
  },
  { label: 'Total Products', show: (s) => s.products },
  { label: 'Total Order', show: (s) => s.orders },
  amount('Total Order Amount', (s) => s.totalPaise),
  amount('Total Coupon Discount', (s) => s.discountPaise),
  amount('Total Admin Commission', (s) => s.commissionPaise),
  amount('Total VAT/TAX', (s) => s.gstPaise + s.platformFeeGstPaise),
  { label: 'Average Ratings', show: (s) => (s.ratingCount ? `${s.rating} ★ (${s.ratingCount})` : 'Not rated yet') },
]
const sellersSchema = z.array(sellerSalesSchema)

export function SellerSalesPage() {
  const [active, setActive] = useState('')
  const period = usePeriod()
  const fetchSellers = useCallback(() => api(`/report/sellers?${period.query}`, sellersSchema), [period.query])
  const state = useNewest(fetchSellers)
  return (
    <>
      <Filters
        note="Orders and money are of delivered orders. The rating is of all the reviews of the seller."
        onReset={() => {
          setActive('')
          period.reset()
        }}
      >
        <Field label="Sellers">
          <select value={active} onChange={(e) => setActive(e.target.value)} className={control}>
            <option value="">All</option>
            <option value="yes">Active</option>
            <option value="no">Inactive</option>
          </select>
        </Field>
        {period.select}
        {period.picker}
      </Filters>
      <LoadState {...state}>
        {(sellers) => (
          <Table
            rows={sellers.filter((seller) => !active || seller.isActive === (active === 'yes'))}
            columns={sellerColumns}
            id={(seller) => seller.id}
            file="grocery-seller-sales-report"
          />
        )}
      </LoadState>
    </>
  )
}

/* ---------- Expenses ---------- */

export function ExpenseReportPage() {
  const period = usePeriod()
  const fetchReport = useCallback(() => api(`/report?${period.query}`, groceryReportSchema), [period.query])
  const state = useNewest(fetchReport)
  return (
    <>
      <Filters onReset={period.reset}>
        {period.select}
        {period.picker}
      </Filters>
      <LoadState {...state}>
        {({ totals }) => (
          <StatCards
            stats={[
              { label: 'Total Expense', value: rupees(totals.waivedDeliveryPaise), icon: IndianRupee, tone: 'red' },
              { label: 'Free Delivery', value: rupees(totals.waivedDeliveryPaise), icon: HandCoins, tone: 'amber' },
              { label: 'Delivered Orders', value: totals.orders, icon: Receipt, tone: 'blue' },
            ]}
          />
        )}
      </LoadState>
      <Note>What the platform paid for: the delivery fee of delivered orders that were large enough for free delivery.</Note>
      <OrderTable
        list="free_delivery"
        filters={period.query}
        file="grocery-expense-report"
        columns={[
          base.number,
          { label: 'Date & Time', show: (o) => dateTime(o.createdAt) },
          { label: 'Expense Type', show: () => 'Free delivery' },
          base.customerName,
          bill('Expense Amount', (b) => b.waivedDeliveryPaise),
        ]}
      />
    </>
  )
}
