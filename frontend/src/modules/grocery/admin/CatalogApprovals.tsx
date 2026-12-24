import { useState } from 'react'
import { CheckCircle2, Eye, XCircle } from 'lucide-react'
import { z } from 'zod'
import { approvedSchema, productRequestsSchema, type EditField, type ProductRequestDto } from '@shared/contracts/grocery/products'
import { ActionError, button, Cell, control, IconButton, Pill, plainButton, rowButton, SearchBox, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, rupees } from './parts'
import { ConfirmWindow, ReasonWindow } from './SellerParts'

const fetchRequests = () => api('/product-requests', productRequestsSchema)
const idSchema = z.object({ id: z.uuid() })
const approve = ({ product, requestedAt }: ProductRequestDto) =>
  api(`/product-requests/${product.id}/approve`, idSchema, { method: 'POST', body: { requestedAt } })

const fieldNames: Record<EditField, string> = { name: 'Name', brand: 'Brand', description: 'Description', image: 'Photo', categoryId: 'Category', packs: 'Pack sizes and prices' }
const isEdit = (request: ProductRequestDto) => request.edits.length > 0

/** "₹30 to ₹90", or one price. */
function priceOf({ product }: ProductRequestDto) {
  const prices = product.packs.map((pack) => pack.pricePaise)
  const [low, high] = [Math.min(...prices), Math.max(...prices)]
  return low === high ? rupees(low) : `${rupees(low)} to ${rupees(high)}`
}
/** Each name once, with how many requests have it. */
const counted = (names: string[]) =>
  [...names.reduce((counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1), new Map<string, number>())].sort(([a], [b]) => a.localeCompare(b))

export function ProductApprovalsPage() {
  const state = useLoad(fetchRequests)
  return <LoadState {...state}>{({ rows, total }) => <Requests requests={rows} total={total} onDone={state.reload} />}</LoadState>
}

const noFilters = { search: '', storeId: '', category: '', kind: '' }

function Requests({ requests, total, onDone }: { requests: ProductRequestDto[]; total: number; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [filters, setFilters] = useState(noFilters)
  const [open, setOpen] = useState<{ action: 'view' | 'reject'; request: ProductRequestDto } | { action: 'all' }>()
  const [notice, setNotice] = useState('')
  const set = (part: Partial<typeof filters>) => setFilters({ ...filters, ...part })
  const close = () => setOpen(undefined)

  const stores = [...new Map(requests.map((r) => [r.product.storeId, r.storeName]))].sort(([, a], [, b]) => a.localeCompare(b))
  const ofStore = requests.filter((r) => !filters.storeId || r.product.storeId === filters.storeId)
  const query = filters.search.trim().toLowerCase()
  const rows = ofStore
    .filter((r) => !filters.category || r.categoryName === filters.category)
    .filter((r) => !filters.kind || isEdit(r) === (filters.kind === 'edit'))
    .filter((r) => `${r.product.name} ${r.product.brand} ${r.categoryName} ${r.storeName}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows, 50)
  const storeName = stores.find(([id]) => id === filters.storeId)?.[1]
  const isFiltered = Object.values(filters).some(Boolean)

  const accept = (request: ProductRequestDto) =>
    run(async () => {
      await approve(request)
      await onDone()
    })
  const acceptAll = async () => {
    // Only what is on this page: a request sent after it was loaded waits for the next look.
    const until = ofStore.map((r) => r.requestedAt).sort().at(-1)
    const { approved } = await api('/product-requests/approve-all', approvedSchema, { method: 'POST', body: { until, ...(filters.storeId ? { storeId: filters.storeId } : {}) } })
    setNotice(`${approved.toLocaleString('en-IN')} approved.${approved < ofStore.length ? ' The others were changed or could not be approved, so they are still here.' : ''}`)
    await onDone()
  }

  return (
    <div className="space-y-6">
      <Toolbar
        note={
          <>
            Pending Product Approvals <Pill tone="amber">{total.toLocaleString('en-IN')}</Pill>
            {total > requests.length && <span className="block">The {requests.length} that have waited longest are shown.</span>}
          </>
        }
      >
        {ofStore.length > 0 && (
          <button type="button" disabled={busy} onClick={() => setOpen({ action: 'all' })} className={`${button} bg-emerald-600 hover:bg-emerald-700`}>
            <CheckCircle2 className="size-4" /> {storeName ? `Approve all from ${storeName}` : 'Bulk Approve All'}
          </button>
        )}
        <SearchBox label="Search by name, category or seller" value={filters.search} onChange={(search) => set({ search })} />
        <select aria-label="Filter by seller" value={filters.storeId} onChange={(e) => set({ storeId: e.target.value, category: '' })} className={control}>
          <option value="">All sellers ({requests.length})</option>
          {stores.map(([id, name]) => (
            <option key={id} value={id}>
              {name} ({requests.filter((r) => r.product.storeId === id).length})
            </option>
          ))}
        </select>
        <select aria-label="Filter by category" value={filters.category} onChange={(e) => set({ category: e.target.value })} className={control}>
          <option value="">All categories</option>
          {counted(ofStore.map((r) => r.categoryName)).map(([name, count]) => (
            <option key={name} value={name}>
              {name} ({count})
            </option>
          ))}
        </select>
        <select aria-label="Filter by type" value={filters.kind} onChange={(e) => set({ kind: e.target.value })} className={control}>
          <option value="">New products and changes</option>
          <option value="new">New products only</option>
          <option value="edit">Changes only</option>
        </select>
        {isFiltered && (
          <button type="button" onClick={() => setFilters(noFilters)} className="text-sm font-medium text-blue-600 hover:underline">
            Clear filters ({rows.length} of {requests.length} match)
          </button>
        )}
      </Toolbar>
      <ActionError error={error} />
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <TableCard
        columns={['S.No', 'Seller', 'Category', 'Item Name', 'Type', 'Status', 'Price', 'Requested Date', { label: 'Action', className: 'text-right' }]}
        isEmpty={!rows.length}
        empty={isFiltered ? 'No requests match your filters' : 'No pending product approvals'}
        footer={pager}
      >
        {shown.map((request, i) => {
          const { product } = request
          return (
            <tr key={product.id} className="hover:bg-slate-50/80">
              <Cell>{start + i + 1}</Cell>
              <Cell>{request.storeName}</Cell>
              <Cell>{request.categoryName}</Cell>
              <Cell>
                <div className="flex items-center gap-3">
                  <Thumb src={product.image} name={product.name} className="size-10" />
                  <span className="font-semibold text-slate-900">{product.name}</span>
                </div>
              </Cell>
              <Cell>
                <Pill tone={isEdit(request) ? 'violet' : 'blue'}>{isEdit(request) ? 'Change' : 'New product'}</Pill>
              </Cell>
              <Cell>
                <Pill tone="amber">Pending</Pill>
              </Cell>
              <Cell className="whitespace-nowrap">{priceOf(request)}</Cell>
              <Cell className="whitespace-nowrap">{dateTime(request.requestedAt)}</Cell>
              <Cell>
                <div className="flex items-center justify-end gap-2">
                  <IconButton icon={Eye} label={`View ${product.name}`} onClick={() => setOpen({ action: 'view', request })} />
                  <button type="button" disabled={busy} onClick={() => void accept(request)} className={`${rowButton} bg-emerald-600`}>
                    Approve
                  </button>
                  <button type="button" disabled={busy} onClick={() => setOpen({ action: 'reject', request })} className={`${rowButton} bg-rose-600`}>
                    Reject
                  </button>
                </div>
              </Cell>
            </tr>
          )
        })}
      </TableCard>

      {open?.action === 'view' && (
        <RequestWindow
          request={open.request}
          error={error}
          onClose={close}
          onReject={() => setOpen({ action: 'reject', request: open.request })}
          onApprove={busy ? undefined : () => void accept(open.request).then((isDone) => isDone && close())}
        />
      )}
      {open?.action === 'reject' && (
        <ReasonWindow
          title="Reject Item"
          note={`Please give a clear reason for rejecting ${isEdit(open.request) ? 'this change to ' : ''}${open.request.product.name}. The seller can correct it and send it again.`}
          submit="Confirm Rejection"
          onClose={close}
          onSend={async (reason) => {
            await api(`/product-requests/${open.request.product.id}/reject`, idSchema, { method: 'POST', body: { reason } })
            await onDone()
          }}
        />
      )}
      {open?.action === 'all' && (
        <ConfirmWindow
          title={`Approve all ${ofStore.length} pending items${storeName ? ` from ${storeName}` : ''}?`}
          note="New products and changed prices reach customers straight away."
          submit="Approve all"
          onClose={close}
          onConfirm={acceptAll}
        />
      )}
    </div>
  )
}

function RequestWindow({
  request,
  error,
  onClose,
  onReject,
  onApprove,
}: {
  request: ProductRequestDto
  error?: string
  onClose: () => void
  onReject: () => void
  onApprove?: () => void
}) {
  const { product, edits } = request
  return (
    <Window title={product.name} note={`${request.storeName} · ${request.categoryName}`} onClose={onClose}>
      {product.image && <img src={photoUrl(product.image)} alt="" className="h-48 w-full rounded-xl bg-slate-50 object-contain" />}
      {edits.length > 0 && (
        <section className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4">
          <p className="text-slate-600">The current version keeps selling until you approve these changes.</p>
          {edits.map(({ field, before, after }) => (
            <div key={field}>
              <p className="text-xs font-semibold text-slate-500">{fieldNames[field]}</p>
              {field === 'image' ? (
                <div className="mt-1 flex items-center gap-3">
                  <Thumb src={before} name={product.name} className="size-16" /> → <Thumb src={after} name={product.name} className="size-16" />
                </div>
              ) : (
                <p>
                  <s className="text-slate-400">{before || 'None'}</s> → <b>{after || 'None'}</b>
                </p>
              )}
            </div>
          ))}
        </section>
      )}
      <section className="rounded-xl border border-slate-200 p-4">
        <p className="mb-2 font-semibold text-slate-900">Pack sizes</p>
        {product.packs.map((pack) => (
          <div key={pack.id} className="flex justify-between py-1">
            <span>
              {pack.label} <span className="text-xs text-slate-500">{pack.stock === null ? 'not counted' : `${pack.stock} in stock`}</span>
            </span>
            <span className="font-medium">
              {pack.mrpPaise > pack.pricePaise && <s className="mr-2 text-slate-400">{rupees(pack.mrpPaise)}</s>}
              {rupees(pack.pricePaise)}
            </span>
          </div>
        ))}
      </section>
      <p>
        <span className="text-slate-500">Brand:</span> {product.brand || 'Not given'}
      </p>
      {product.description && <p className="whitespace-pre-line text-slate-600">{product.description}</p>}
      <p className="text-xs text-slate-500">Requested {dateTime(request.requestedAt)}</p>
      <ActionError error={error} />
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onReject} className={plainButton}>
          <XCircle className="size-4 text-rose-600" /> Reject
        </button>
        <button type="button" disabled={!onApprove} onClick={onApprove} className={button}>
          <CheckCircle2 className="size-4" /> {edits.length ? 'Approve changes' : 'Approve Item'}
        </button>
      </div>
    </Window>
  )
}
