import { useState } from 'react'
import { Ban, CircleCheck, Eye, Pencil, RotateCcw, Store, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { adminSellerSchema, type AdminSellerDto } from '@shared/contracts/grocery/sellers'
import { printTable } from '../../../admin/exports'
import {
  ActionError, AddButton, Cell, ExportButton, IconButton, PillTabs, SearchBox, StatCards, Switch, TableCard, Toolbar, useAction, usePager,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './parts'
import { RequestList } from './SellerApprovals'
import { SellerForm } from './SellerForm'
import {
  ApprovalPill, areaOf, changeSeller, ConfirmWindow, DetailButton, fetchSellers, OwnerCell, Rating, ReasonWindow, SellerCell, SellerDetails, shortId,
} from './SellerParts'

type Tab = 'all' | 'pending' | 'approved' | 'rejected' | 'active' | 'inactive'
type Open = { action: 'view' | 'edit' | 'ban' | 'restore' | 'delete'; seller: AdminSellerDto } | { action: 'add' }

/** Customers see it and it takes orders. */
const isActive = (seller: AdminSellerDto) => seller.isActive && seller.isAcceptingOrders
const inTab: Record<Tab, (seller: AdminSellerDto) => boolean> = {
  all: () => true,
  pending: (seller) => seller.approvalStatus === 'pending',
  approved: (seller) => seller.approvalStatus === 'approved',
  rejected: (seller) => seller.approvalStatus === 'rejected',
  active: isActive,
  inactive: (seller) => seller.approvalStatus === 'approved' && !isActive(seller),
}
const labels: Record<Tab, string> = {
  all: 'All',
  pending: 'Pending (In review)',
  approved: 'Approved',
  rejected: 'Rejected',
  active: 'Active',
  inactive: 'Inactive',
}

export function SellersPage() {
  const state = useLoad(fetchSellers)
  return <LoadState {...state}>{(sellers) => <Sellers sellers={sellers} onDone={state.reload} />}</LoadState>
}

function Sellers({ sellers, onDone }: { sellers: AdminSellerDto[]; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('all')
  const [open, setOpen] = useState<Open>()
  const count = (key: Tab) => sellers.filter(inTab[key]).length
  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Total sellers', value: sellers.length, icon: Store },
          { label: 'Active sellers', value: count('active'), note: 'Shown to customers and taking orders', icon: CircleCheck, tone: 'green' },
          { label: 'Inactive sellers', value: count('inactive'), note: 'Approved, but hidden or offline', icon: Ban, tone: 'red' },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs value={tab} onChange={setTab} tabs={(Object.keys(labels) as Tab[]).map((value) => ({ value, label: labels[value], count: count(value) }))} />
        <AddButton label="Add Seller" onClick={() => setOpen({ action: 'add' })} />
      </div>
      {tab === 'pending' || tab === 'rejected' ? (
        <RequestList key={tab} status={tab} sellers={sellers} onDone={onDone} />
      ) : (
        <SellerTable sellers={sellers.filter(inTab[tab])} onOpen={setOpen} onDone={onDone} />
      )}
      {open && <SellerWindows open={open} onOpen={setOpen} onDone={onDone} />}
    </div>
  )
}

function SellerTable({ sellers, onOpen, onDone }: { sellers: AdminSellerDto[]; onOpen: (open: Open) => void; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const rows = sellers.filter((s) => `${s.name} ${s.ownerName} ${s.phone} ${areaOf(s)} ${shortId(s.id)}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows)

  const setAccepting = (seller: AdminSellerDto, isAcceptingOrders: boolean) =>
    void run(async () => {
      await api(`/sellers/${seller.id}/accepting`, adminSellerSchema, { method: 'PUT', body: { isAcceptingOrders } })
      await onDone()
    })
  const print = () =>
    printTable(
      'Sellers',
      ['SL', 'Seller', 'Owner', 'Phone', 'Area', 'Rating', 'Status', 'Orders'],
      rows.map((s, i) => [String(i + 1), s.name, s.ownerName, s.phone, areaOf(s), s.rating.toFixed(1), s.approvalStatus, s.isAcceptingOrders ? 'Taking orders' : 'Offline'])
    )

  return (
    <>
      <Toolbar>
        <SearchBox label="Search by seller name" value={search} onChange={setSearch} />
        <ExportButton disabled={!rows.length} onClick={print} />
      </Toolbar>
      <ActionError error={error} />
      <TableCard
        columns={['SL', 'Seller Info', 'Owner Info', 'Area', 'Rating', 'Status', { label: 'Action', className: 'text-right' }]}
        isEmpty={!rows.length}
        empty="No Data Found"
        emptyNote="No sellers match your search"
        footer={pager}
      >
        {shown.map((seller, i) => (
          <tr key={seller.id} className="hover:bg-slate-50/80">
            <Cell>{start + i + 1}</Cell>
            <Cell>
              <SellerCell seller={seller} onOpen={() => onOpen({ action: 'view', seller })} />
            </Cell>
            <Cell>
              <OwnerCell seller={seller} />
            </Cell>
            <Cell>{areaOf(seller)}</Cell>
            <Cell>
              <Rating rating={seller.rating} />
            </Cell>
            <Cell>
              <ApprovalPill state={seller.approvalStatus} />
              {seller.approvalStatus === 'approved' && (
                <div className="mt-2 flex items-center gap-2 text-[11px] font-semibold whitespace-nowrap text-slate-600">
                  <Switch on={seller.isAcceptingOrders} disabled={busy} label={`${seller.name} takes orders`} onChange={(on) => setAccepting(seller, on)} />
                  {seller.isAcceptingOrders ? 'Taking orders' : 'Offline'}
                  {!seller.isActive && ' · hidden from customers'}
                </div>
              )}
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Eye} label={`View ${seller.name}`} onClick={() => onOpen({ action: 'view', seller })} />
                <IconButton icon={Pencil} label={`Edit ${seller.name}`} onClick={() => onOpen({ action: 'edit', seller })} />
                {seller.approvalStatus === 'approved' ? (
                  <IconButton icon={Ban} tone="red" label={`Ban ${seller.name}`} onClick={() => onOpen({ action: 'ban', seller })} />
                ) : (
                  <IconButton
                    icon={RotateCcw}
                    label={seller.approvalStatus === 'pending' ? `Approve ${seller.name}` : `Restore ${seller.name}`}
                    onClick={() => onOpen({ action: 'restore', seller })}
                  />
                )}
                <IconButton icon={Trash2} tone="red" label={`Delete ${seller.name}`} onClick={() => onOpen({ action: 'delete', seller })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </>
  )
}

function SellerWindows({ open, onOpen, onDone }: { open: Open; onOpen: (open?: Open) => void; onDone: () => Promise<void> }) {
  const close = () => onOpen(undefined)
  if (open.action === 'add') return <SellerForm onClose={close} onSaved={onDone} />
  const { seller } = open
  if (open.action === 'edit') return <SellerForm seller={seller} onClose={close} onSaved={onDone} />
  if (open.action === 'view') {
    return (
      <SellerDetails seller={seller} onClose={close}>
        <DetailButton label="Edit Details" onClick={() => onOpen({ action: 'edit', seller })} />
      </SellerDetails>
    )
  }
  if (open.action === 'ban') {
    return (
      <ReasonWindow
        title={`Ban ${seller.name}?`}
        note="Customers no longer see this store and it takes no new orders. Orders it already has go on. The owner can read the reason."
        submit="Ban Seller"
        onClose={close}
        onSend={async (reason) => {
          await changeSeller(seller, 'reject', { reason })
          await onDone()
        }}
      />
    )
  }
  if (open.action === 'restore') {
    return (
      <ConfirmWindow
        title={`Approve ${seller.name}?`}
        note="Customers can see this store straight away. The seller switches its orders on in the Vendor app."
        submit="Approve"
        onClose={close}
        onConfirm={async () => {
          await changeSeller(seller, 'approve')
          await onDone()
        }}
      />
    )
  }
  return (
    <ConfirmWindow
      title={`Delete ${seller.name}?`}
      note={`This deletes the store and its ${seller.productCount.toLocaleString('en-IN')} products for good. A seller that has orders cannot be deleted.`}
      submit="Delete Seller"
      onClose={close}
      onConfirm={async () => {
        await api(`/sellers/${seller.id}`, z.object({ id: z.uuid() }), { method: 'DELETE' })
        await onDone()
      }}
    />
  )
}
