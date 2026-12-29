import { useCallback, useState, type ReactNode } from 'react'
import { Printer } from 'lucide-react'
import type { InvoiceDetailDto, InvoiceDto } from '@shared/contracts/warehousing'
import { printTable } from '../../admin/exports'
import { Pill, plainButton, smallButton, StatCards, Window } from '../../admin/look'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { dateTime, day, Line, List, rupees, Two } from './parts'

/** The monthly storage invoices, the same for the seller, the warehouse and the admin. */

const linesOf = (one: InvoiceDto) => ([
  [`Storage, ${one.placeDays.toLocaleString('en-IN')} places × days`, one.storagePaise], [`Units received: ${one.unitsReceived.toLocaleString('en-IN')}`, one.handlingPaise], [`Orders sent: ${one.orders}`, one.ordersPaise],
  [`Further items in them: ${one.extraItems}`, one.itemsPaise], [`Packed in jobs: ${one.packedUnits}`, one.packingPaise],
] as const).filter(([, paise]) => paise > 0)

/** `load` and `loadOne` must be stable between renders. */
export function InvoiceList({ load, loadOne, note, top }: { load: () => Promise<InvoiceDto[]>; loadOne: (id: string) => Promise<InvoiceDetailDto>; note: string; top?: ReactNode }) {
  const state = useLoad(load)
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(rows) => {
        const sum = (list: InvoiceDto[]) => rupees(list.reduce((total, { totalPaise }) => total + totalPaise, 0))
        const open = rows.filter(({ paidAt }) => !paidAt)
        return (
          <div className="space-y-6">
            <StatCards stats={[{ label: 'Open', value: sum(open), note: `Invoices: ${open.length}` }, { label: 'Paid', value: sum(rows.filter(({ paidAt }) => paidAt)), note: `Invoices: ${rows.length - open.length}` }]} />
            {top}
            <List
              rows={rows} label="Number, seller or warehouse" empty="The first invoice comes when the month is over" note={note} words={(row) => `${row.code} ${row.sellerName} ${row.warehouseName}`} columns={['Invoice', 'Seller', 'Warehouse', 'Days', 'Total', 'Status', '']}
              cells={(row) => [<Two top={row.code} bottom={dateTime(row.createdAt)} />, row.sellerName, row.warehouseName, `${day(row.firstDay)} – ${day(row.lastDay)}`, <b>{rupees(row.totalPaise)}</b>, row.paidAt ? <Pill tone="green">Paid</Pill> : <Pill tone="amber">Open</Pill>, <button type="button" className={smallButton} onClick={() => setOpenId(row.id)}>Open</button>]}
            />
            {openId && <InvoiceWindow key={openId} id={openId} loadOne={loadOne} onClose={() => setOpenId(undefined)} />}
          </div>
        )
      }}
    </LoadState>
  )
}

function InvoiceWindow({ id, loadOne, onClose }: { id: string; loadOne: (id: string) => Promise<InvoiceDetailDto>; onClose: () => void }) {
  const state = useLoad(useCallback(() => loadOne(id), [id, loadOne]))
  const one = state.data
  return (
    <Window wide title={one ? `Invoice ${one.code}` : 'Invoice'} note={one && `${one.sellerName} at ${one.warehouseName}, ${day(one.firstDay)} – ${day(one.lastDay)}`} onClose={onClose}>
      <LoadState {...state}>
        {(data) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {data.paidAt ? <Pill tone="green">Paid on {dateTime(data.paidAt)}</Pill> : <Pill tone="amber">Not paid yet</Pill>}
              <button type="button" className={plainButton} onClick={() => printTable(`Invoice ${data.code}, ${data.sellerName}, ${data.warehouseName}, ${day(data.firstDay)} – ${day(data.lastDay)}`, ['What', 'Amount'], [...linesOf(data).map(([label, paise]) => [label, rupees(paise)]), ['Total', rupees(data.totalPaise)]])}><Printer className="size-4" /> Print</button>
            </div>
            <div>{linesOf(data).map(([label, paise]) => <Line key={label} label={label}>{rupees(paise)}</Line>)}<Line label="Total"><span className="text-lg">{rupees(data.totalPaise)}</span></Line></div>
            <p className="text-xs text-slate-500">Without tax. Every number comes from the events below.</p>
            <Events title="Places each day" rows={data.days.map((row) => [day(row.day), `${row.units} places`])} />
            <Events title="Arrivals" rows={data.arrivals.map((row) => [row.code, `${row.units} units`])} />
            <Events title="Orders sent" rows={data.sent.map((row) => [row.externalId, `${row.items} items`])} />
            <Events title="Packing jobs" rows={data.packed.map((row) => [`${row.code}, ${row.units} pieces`, rupees(row.paise)])} />
          </div>
        )}
      </LoadState>
    </Window>
  )
}
const Events = ({ title, rows }: { title: string; rows: string[][] }) => rows.length > 0 && (
  <details className="rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer font-semibold">{title} ({rows.length})</summary><div className="mt-2">{rows.map(([label, value], index) => <Line key={index} label={label!}>{value}</Line>)}</div></details>
)
