import { useCallback, useState } from 'react'
import { Eye, IndianRupee, Receipt } from 'lucide-react'
import { groceryReportSchema, type StoreSales, type TaxLine } from '@shared/contracts/grocery/reports'
import { Cell, IconButton, StatCards, TableCard, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { Filters, joinQuery, queryOf, useNewest } from './desk'
import { base, OrderTable } from './OrderTable'
import { amount, api, Note, rupees, Table, type Column } from './parts'
import { usePeriod } from './period'

const sources: Record<TaxLine['source'], string> = { products: 'Products', delivery: 'Delivery fee', platform_fee: 'Platform fee' }
const taxOf = (store: Pick<StoreSales, 'gstPaise' | 'platformFeeGstPaise'>) => store.gstPaise + store.platformFeeGstPaise

export function TaxReportPage() {
  const period = usePeriod()
  const fetchReport = useCallback(() => api(`/report?${period.query}`, groceryReportSchema), [period.query])
  const state = useNewest(fetchReport)
  const [open, setOpen] = useState<StoreSales>()

  const columns: Column<StoreSales>[] = [
    { label: 'Income Source', show: (store) => store.name },
    { label: 'Total Order', show: (store) => store.orders },
    amount('Total Income', (store) => store.itemsPaise + store.deliveryPaise + store.platformFeePaise),
    amount('Total Tax', taxOf),
    { label: 'Action', show: (store) => <IconButton icon={Eye} label={`View the orders of ${store.name}`} onClick={() => setOpen(store)} />, text: false },
  ]

  return (
    <>
      <Filters
        note="GST collected on delivered orders. No GST is charged on the delivery fee. While the GST in “Platform Rates & Fees” is 0%, product prices already include it and it is not shown apart here."
        onReset={period.reset}
      >
        {period.select}
        {period.picker}
      </Filters>
      <LoadState {...state}>
        {({ stores, tax }) => (
          <>
            <StatCards
              stats={[
                { label: 'Total Income', value: rupees(tax.reduce((sum, line) => sum + line.incomePaise, 0)), icon: IndianRupee, tone: 'green' },
                { label: 'Total Tax', value: rupees(tax.reduce((sum, line) => sum + line.taxPaise, 0)), icon: Receipt, tone: 'amber' },
              ]}
            />
            <Table rows={stores} columns={columns} id={(store) => store.id} file="grocery-tax-report" />
            <Note>What the tax was charged on, for all sellers together:</Note>
            <TableCard columns={['Charged For', 'Total Income', 'Total Tax']}>
              {tax.map((line) => (
                <tr key={line.source}>
                  <Cell>{sources[line.source]}</Cell>
                  <Cell>{rupees(line.incomePaise)}</Cell>
                  <Cell>{rupees(line.taxPaise)}</Cell>
                </tr>
              ))}
            </TableCard>
          </>
        )}
      </LoadState>
      {open && (
        <Window wide title={open.name} note={`Tax of delivered orders · ${period.label}`} onClose={() => setOpen(undefined)}>
          <OrderTable
            list="delivered"
            filters={joinQuery(queryOf({ storeId: open.id }), period.query)}
            file="grocery-seller-tax"
            search="Search order or customer"
            size={10}
            columns={[
              base.number,
              base.date,
              amount('Subtotal', (o) => o.bill.itemsPaise),
              amount('Tax', (o) => taxOf(o.bill)),
              amount('Total Amount', (o) => o.bill.totalPaise),
            ]}
          />
        </Window>
      )}
    </>
  )
}
