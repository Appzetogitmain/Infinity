import { useState } from 'react'
import { Eye, FileText, Star } from 'lucide-react'
import { sellerReviewsSchema, type SellerReviewDto } from '@shared/contracts/grocery/sellers'
import { downloadCsv, printTable } from '../../../admin/exports'
import { Cell, ExportButton, IconButton, plainButton, SearchBox, TableCard, Toolbar, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, Two } from './parts'

const fetchReviews = () => api('/seller-reviews', sellerReviewsSchema)
const columns = ['SI', 'Order ID', 'Seller', 'Customer', 'Review', 'Rating', 'Date & Time']

const Stars = ({ rating }: { rating: number }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap">
    {Array.from({ length: rating }, (_, i) => (
      <Star key={i} className="size-3.5 fill-amber-400 text-amber-400" />
    ))}
    <span className="ml-1 font-medium">{rating}</span>
  </span>
)

export function SellerReviewsPage() {
  const state = useLoad(fetchReviews)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<SellerReviewDto>()
  const query = search.trim().toLowerCase()
  const rows = (state.data?.rows ?? []).filter((r) => `${r.storeName} ${r.customerName} ${r.comment} ${r.orderNumber}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows)
  const exported = rows.map((r, i) => [String(i + 1), r.orderNumber, r.storeName, r.customerName, r.comment, String(r.rating), dateTime(r.createdAt)])

  return (
    <LoadState {...state}>
      {({ rows: loaded, total }) => (
        <div className="space-y-6">
          <Toolbar note={total > loaded.length ? `The newest ${loaded.length.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} reviews.` : 'What customers said about delivered orders.'}>
            <SearchBox label="Search by seller or customer" value={search} onChange={setSearch} />
            <ExportButton disabled={!rows.length} onClick={() => downloadCsv('seller-reviews', columns, exported)} />
            <button type="button" disabled={!rows.length} onClick={() => printTable('Seller Reviews', columns, exported)} className={plainButton}>
              <FileText className="size-4" /> PDF
            </button>
          </Toolbar>
          <TableCard columns={columns} isEmpty={!rows.length} empty="No reviews found" footer={pager}>
            {shown.map((review, i) => (
              <tr key={review.id} className="hover:bg-slate-50/80">
                <Cell>{start + i + 1}</Cell>
                <Cell className="font-medium whitespace-nowrap">{review.orderNumber}</Cell>
                <Cell>{review.storeName}</Cell>
                <Cell>{review.customerName}</Cell>
                <Cell>
                  <div className="flex items-center gap-2">
                    <span className="max-w-60 truncate">{review.comment || 'No review'}</span>
                    <IconButton icon={Eye} label={`Read the review of ${review.customerName}`} onClick={() => setOpen(review)} />
                  </div>
                </Cell>
                <Cell>
                  <Stars rating={review.rating} />
                </Cell>
                <Cell className="whitespace-nowrap">{dateTime(review.createdAt)}</Cell>
              </tr>
            ))}
          </TableCard>
          {open && (
            <Window title="Review Details" onClose={() => setOpen(undefined)}>
              <div className="grid grid-cols-2 gap-4">
                <Two top={open.orderNumber} bottom="Order ID" />
                <Two top={open.storeName} bottom="Seller" />
                <Two top={open.customerName} bottom="Customer" />
                <Two top={<Stars rating={open.rating} />} bottom="Rating" />
              </div>
              <p className="rounded-xl bg-slate-50 p-4 whitespace-pre-line text-slate-800">{open.comment || 'No review text provided'}</p>
              <p className="text-xs text-slate-500">Submitted {dateTime(open.createdAt)}</p>
            </Window>
          )}
        </div>
      )}
    </LoadState>
  )
}
