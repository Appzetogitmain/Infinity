import { useState } from 'react'
import { Check, Eye, Filter, X } from 'lucide-react'
import type { AdminSellerDto } from '@shared/contracts/grocery/sellers'
import { button, Cell, control, IconButton, PillTabs, plainButton, SearchBox, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { dateTime } from './parts'
import { ApprovalPill, areaOf, changeSeller, ConfirmWindow, DetailButton, fetchSellers, OwnerCell, ReasonWindow, SellerCell, SellerDetails } from './SellerParts'

type Tab = 'pending' | 'rejected'
type Open = { action: 'view' | 'approve' | 'reject'; seller: AdminSellerDto }
const noFilters = { city: '', from: '', to: '' }

/** The day in India, such as 2026-12-24. */
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export function SellerApprovalsPage() {
  const state = useLoad(fetchSellers)
  const [tab, setTab] = useState<Tab>('pending')
  return (
    <LoadState {...state}>
      {(sellers) => {
        const count = (status: Tab) => sellers.filter((seller) => seller.approvalStatus === status).length
        const tabs = [
          { value: 'pending' as const, label: 'Pending Requests', count: count('pending') },
          { value: 'rejected' as const, label: 'Rejected Requests', count: count('rejected') },
        ]
        return (
          <div className="space-y-6">
            <PillTabs value={tab} onChange={setTab} tabs={tabs} />
            <RequestList key={tab} status={tab} sellers={sellers} onDone={state.reload} />
          </div>
        )
      }}
    </LoadState>
  )
}

/** The sellers of one state, with what the admin can answer. Also shown in the tabs of All Sellers. */
export function RequestList({ status, sellers, onDone }: { status: Tab; sellers: AdminSellerDto[]; onDone: () => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(noFilters)
  const [showFilters, setShowFilters] = useState(false)
  const [open, setOpen] = useState<Open>()
  const close = () => setOpen(undefined)

  const query = search.trim().toLowerCase()
  const all = sellers.filter((seller) => seller.approvalStatus === status)
  const rows = all
    .filter((seller) => `${seller.name} ${seller.ownerName} ${seller.phone}`.toLowerCase().includes(query))
    .filter((seller) => !filters.city || seller.city === filters.city)
    .filter((seller) => (!filters.from || dayOf(seller.requestedAt) >= filters.from) && (!filters.to || dayOf(seller.requestedAt) <= filters.to))
    // Those who have waited longest come first.
    .sort((a, b) => (status === 'pending' ? a.requestedAt.localeCompare(b.requestedAt) : b.requestedAt.localeCompare(a.requestedAt)))
  const { shown, start, pager } = usePager(rows)
  const active = Object.values(filters).filter(Boolean).length
  const cities = [...new Set(all.map((seller) => seller.city))].sort()

  return (
    <div className="space-y-6">
      <Toolbar note={status === 'pending' ? 'Sellers who registered in the Vendor app. Customers see a store once it is approved.' : 'A rejected seller can change their details and send them again.'}>
        <SearchBox label="Search by seller, owner or phone" value={search} onChange={setSearch} />
        <button type="button" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)} className={plainButton}>
          <Filter className="size-4" /> Filter{active ? ` (${active})` : ''}
        </button>
        {showFilters && (
          <div className="flex w-full flex-wrap items-center gap-3 text-sm font-medium">
            <select aria-label="City" value={filters.city} onChange={(e) => setFilters({ ...filters, city: e.target.value })} className={control}>
              <option value="">All cities</option>
              {cities.map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
            <label className="flex items-center gap-2">
              From <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className={control} />
            </label>
            <label className="flex items-center gap-2">
              To <input type="date" min={filters.from} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className={control} />
            </label>
            <button type="button" disabled={!active} onClick={() => setFilters(noFilters)} className={plainButton}>
              Clear All
            </button>
          </div>
        )}
      </Toolbar>
      <TableCard
        columns={['SL', 'Seller Info', 'Owner Info', 'Area', 'Requested', 'Status', { label: 'Action', className: 'text-right' }]}
        isEmpty={!rows.length}
        empty="No Data Found"
        emptyNote={all.length ? 'No seller requests match your search' : status === 'pending' ? 'No seller is waiting for approval' : 'No seller is rejected'}
        footer={pager}
      >
        {shown.map((seller, i) => (
          <tr key={seller.id} className="hover:bg-slate-50/80">
            <Cell>{start + i + 1}</Cell>
            <Cell>
              <SellerCell seller={seller} onOpen={() => setOpen({ action: 'view', seller })} />
            </Cell>
            <Cell>
              <OwnerCell seller={seller} />
            </Cell>
            <Cell>{areaOf(seller)}</Cell>
            <Cell className="whitespace-nowrap">{dateTime(seller.requestedAt)}</Cell>
            <Cell>
              <ApprovalPill state={seller.approvalStatus} />
              {seller.rejectionReason && <p className="mt-1 max-w-60 text-xs text-rose-600">{seller.rejectionReason}</p>}
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Eye} label={`View ${seller.name}`} onClick={() => setOpen({ action: 'view', seller })} />
                <IconButton icon={Check} label={status === 'pending' ? `Approve ${seller.name}` : `Approve ${seller.name} again`} onClick={() => setOpen({ action: 'approve', seller })} />
                {status === 'pending' && <IconButton icon={X} tone="red" label={`Reject ${seller.name}`} onClick={() => setOpen({ action: 'reject', seller })} />}
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>

      {open?.action === 'view' && (
        <SellerDetails seller={open.seller} onClose={close}>
          {status === 'pending' && <DetailButton label="Reject" onClick={() => setOpen({ ...open, action: 'reject' })} />}
          <button type="button" className={button} onClick={() => setOpen({ ...open, action: 'approve' })}>
            Approve
          </button>
        </SellerDetails>
      )}
      {open?.action === 'approve' && (
        <ConfirmWindow
          title={`Approve ${open.seller.name}?`}
          note="Customers can see this store straight away. The seller switches its orders on in the Vendor app."
          submit="Approve Request"
          onClose={close}
          onConfirm={async () => {
            await changeSeller(open.seller, 'approve')
            await onDone()
          }}
        />
      )}
      {open?.action === 'reject' && (
        <ReasonWindow
          title={`Reject ${open.seller.name}?`}
          note="The seller sees this reason and can send their details again."
          submit="Reject Request"
          onClose={close}
          onSend={async (reason) => {
            await changeSeller(open.seller, 'reject', { reason })
            await onDone()
          }}
        />
      )}
    </div>
  )
}
