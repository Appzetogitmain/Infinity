import { useState } from 'react'
import { z } from 'zod'
import { b2bAdminRfqSchema, type B2bAdminRfq, type B2bQuote } from '@shared/contracts/b2b'
import { Cell, Pill, SearchBox, smallButton, TableCard, Toolbar, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, when } from './api'
import { Fact } from './parts'

const fetchRfqs = () => api('/rfqs', z.array(b2bAdminRfqSchema))
const rfqNames: Record<B2bAdminRfq['status'], [string, Tone]> = { open: ['Open', 'blue'], awarded: ['Ordered', 'green'], closed: ['Closed', 'grey'] }
const quoteNames: Record<B2bQuote['status'], [string, Tone]> = { sent: ['Waiting for buyer', 'amber'], accepted: ['Accepted', 'green'], rejected: ['Refused', 'red'] }
const RfqPill = ({ status }: Pick<B2bAdminRfq, 'status'>) => <Pill tone={rfqNames[status][1]}>{rfqNames[status][0]}</Pill>
const QuotePill = ({ status }: Pick<B2bQuote, 'status'>) => <Pill tone={quoteNames[status][1]}>{quoteNames[status][0]}</Pill>

type Pair = { rfq: B2bAdminRfq; quote: B2bQuote }

function Loaded({ children }: { children: (rfqs: B2bAdminRfq[]) => React.ReactNode }) {
  const state = useLoad(fetchRfqs)
  return <LoadState {...state}>{(rfqs) => <>{children(rfqs)}</>}</LoadState>
}
const pairsOf = (rfqs: B2bAdminRfq[]) => rfqs.flatMap((rfq) => rfq.quotes.map((quote) => ({ rfq, quote })))
export const RfqsPage = () => <Loaded>{(rfqs) => <Rfqs rfqs={rfqs} />}</Loaded>
export const QuotationsPage = () => <Loaded>{(rfqs) => <Quotes note="Every quotation of the newest 300 requests." pairs={pairsOf(rfqs)} />}</Loaded>
/** More than the first price of the supplier: the two are talking. */
export const NegotiationsPage = () => <Loaded>{(rfqs) => <Quotes note="Quotations where buyer and supplier discuss the price." pairs={pairsOf(rfqs).filter(({ quote }) => quote.offers.length > 1)} />}</Loaded>

function Rfqs({ rfqs }: { rfqs: B2bAdminRfq[] }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<B2bAdminRfq>()
  const rows = rfqs.filter((r) => has(query, r.number, r.title, r.buyerName, r.categoryName))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <Toolbar note="What buyers asked prices for. The newest 300.">
        <SearchBox label="Request, buyer or category" value={query} onChange={setQuery} />
      </Toolbar>
      <TableCard columns={['Request', 'Buyer', 'Quantity', 'Asked price', 'Quotations', 'Closes', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="No requests yet" footer={pager}>
        {shown.map((r) => (
          <tr key={r.id} className="hover:bg-slate-50/80">
            <Cell><p className="font-medium text-slate-900">{r.title}</p><p className="text-xs text-slate-500">{r.number} · {r.categoryName}</p></Cell>
            <Cell>{r.buyerName}<p className="text-xs text-slate-500">{r.buyerPhone}</p></Cell>
            <Cell>{r.quantity.toLocaleString('en-IN')} {r.unit}</Cell>
            <Cell>{r.targetPricePaise === null ? '—' : rupees(r.targetPricePaise)}</Cell>
            <Cell>{r.quotes.length} of {r.suppliers.length}</Cell>
            <Cell>{when(r.closesAt)}</Cell>
            <Cell><RfqPill status={r.status} /></Cell>
            <Cell><div className="flex justify-end"><button type="button" className={smallButton} onClick={() => setOpen(r)}>View</button></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window wide title={open.title} note={open.number} onClose={() => setOpen(undefined)}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Fact label="Buyer">{open.buyerName}</Fact>
            <Fact label="Quantity">{`${open.quantity} ${open.unit}`}</Fact>
            <Fact label="Deliver to">{`${open.deliverTo.city} ${open.deliverTo.pincode}`}</Fact>
          </div>
          <Fact label="Details"><p className="whitespace-pre-wrap">{open.details}</p></Fact>
          <Fact label="Asked suppliers">{open.suppliers.map((s) => <p key={s.id}>{s.name} · {{ waiting: 'no answer yet', quoted: 'sent a quotation', declined: 'declined' }[s.answer]}</p>)}</Fact>
          <TableCard columns={['Supplier', 'Price', 'Freight', 'Total with GST', 'Delivery', 'Status']} isEmpty={!open.quotes.length} empty="No quotations yet">
            {open.quotes.map((q) => (
              <tr key={q.id}>
                <Cell>{q.supplier.name}</Cell><Cell>{rupees(q.pricePaise)}</Cell><Cell>{rupees(q.freightPaise)}</Cell><Cell>{rupees(q.totalPaise)}</Cell><Cell>{q.leadDays} days</Cell><Cell><QuotePill status={q.status} /></Cell>
              </tr>
            ))}
          </TableCard>
        </Window>
      )}
    </div>
  )
}

function Quotes({ note, pairs }: { note: string; pairs: Pair[] }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Pair>()
  const rows = pairs.filter(({ rfq, quote }) => has(query, rfq.number, rfq.title, rfq.buyerName, quote.supplier.name))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <Toolbar note={note}>
        <SearchBox label="Request, buyer or supplier" value={query} onChange={setQuery} />
      </Toolbar>
      <TableCard columns={['Request', 'Buyer', 'Supplier', 'Price', 'Buyer asks', 'Total with GST', 'Valid until', 'Status', { label: 'Actions', className: 'text-right' }]} isEmpty={!rows.length} empty="Nothing here yet" footer={pager}>
        {shown.map((pair) => (
          <tr key={pair.quote.id} className="hover:bg-slate-50/80">
            <Cell><p className="font-medium text-slate-900">{pair.rfq.title}</p><p className="text-xs text-slate-500">{pair.rfq.number}</p></Cell>
            <Cell>{pair.rfq.buyerName}</Cell>
            <Cell>{pair.quote.supplier.name}</Cell>
            <Cell>{rupees(pair.quote.pricePaise)} / {pair.rfq.unit}</Cell>
            <Cell>{pair.quote.counterPaise === null ? '—' : rupees(pair.quote.counterPaise)}</Cell>
            <Cell>{rupees(pair.quote.totalPaise)}</Cell>
            <Cell>{when(pair.quote.validUntil)}</Cell>
            <Cell><QuotePill status={pair.quote.status} /></Cell>
            <Cell><div className="flex justify-end"><button type="button" className={smallButton} onClick={() => setOpen(pair)}>History</button></div></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.rfq.title} note={`${open.rfq.buyerName} and ${open.quote.supplier.name}`} onClose={() => setOpen(undefined)}>
          {open.quote.offers.map((offer) => (
            <div key={offer.id} className={`max-w-[85%] rounded-2xl border border-slate-200 p-3 ${offer.by === 'buyer' ? 'bg-slate-50' : 'ml-auto bg-blue-50'}`}>
              <p className="text-xs font-semibold text-slate-500">{offer.by === 'buyer' ? open.rfq.buyerName : open.quote.supplier.name} · {when(offer.createdAt)}</p>
              {offer.pricePaise !== null && <p className="font-bold text-slate-900">{rupees(offer.pricePaise)} / {open.rfq.unit}</p>}
              {offer.message && <p className="whitespace-pre-wrap">{offer.message}</p>}
            </div>
          ))}
        </Window>
      )}
    </div>
  )
}
