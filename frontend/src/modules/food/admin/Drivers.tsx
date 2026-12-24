import { useCallback, useState } from 'react'
import { Ban, Check, Eye, X } from 'lucide-react'
import { z } from 'zod'
import { deliveryPartnerSchema, type DeliveryPartnerDto } from '@shared/contracts/food/people'
import { Cell, control, IconButton, Pill, PillTabs, SearchBox, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Badge, rupees, words } from './parts'
import { ApproveWindow, DenyWindow, PartnerWindow } from './DriverWindows'
import { AccountPill, Contact, count, date, ExportButtons, NameButton } from './PersonParts'

const listSchema = z.array(deliveryPartnerSchema)
type Status = DeliveryPartnerDto['status']
/** The window that is open, and for whom. */
type Open = { window: 'view' | 'approve' | 'deny'; partner: DeliveryPartnerDto }

function usePartners(status: Status) {
  const fetchPartners = useCallback(() => api(`/people/delivery-partners?status=${status}`, listSchema), [status])
  const state = useLoad(fetchPartners)
  const [open, setOpen] = useState<Open>()
  const close = useCallback(() => setOpen(undefined), [])
  const done = async () => {
    await state.reload()
    close()
  }
  const windows = open && (
    <>
      {open.window === 'view' && <PartnerWindow partner={open.partner} onClose={close} />}
      {open.window === 'approve' && <ApproveWindow partner={open.partner} onClose={close} onDone={done} />}
      {open.window === 'deny' && <DenyWindow partner={open.partner} onClose={close} onDone={done} />}
    </>
  )
  return { state, setOpen, windows }
}

const fits = (p: DeliveryPartnerDto, query: string) =>
  `${p.name} ${p.phone} ${p.email ?? ''} ${p.vehicleNumber}`.toLowerCase().includes(query.trim().toLowerCase())

/* ---------- All Delivery Partners ---------- */

type Presence = 'all' | 'online' | 'offline'

function Partners({ partners, onOpen }: { partners: DeliveryPartnerDto[]; onOpen: (open: Open) => void }) {
  const [query, setQuery] = useState('')
  const [presence, setPresence] = useState<Presence>('all')
  const found = partners.filter((p) => fits(p, query) && (presence === 'all' || p.isOnline === (presence === 'online')))
  const { shown, start, pager } = usePager(found)
  const online = partners.filter((p) => p.isOnline).length
  return (
    <div className="space-y-6">
      <Toolbar
        note={
          <PillTabs
            value={presence}
            onChange={setPresence}
            tabs={[
              { value: 'all', label: 'All', count: partners.length },
              { value: 'online', label: 'Online', count: online },
              { value: 'offline', label: 'Offline', count: partners.length - online },
            ]}
          />
        }
      >
        <SearchBox label="Search by name or phone" value={query} onChange={setQuery} />
        <ExportButtons
          title="Delivery Partners"
          file="delivery-partners"
          columns={['SI', 'Name', 'Phone', 'Email', 'Zone', 'Total Orders', 'Pocket Balance (Rs)', 'Cash In Hand (Rs)', 'Status']}
          rows={found.map((p, index) => [
            index + 1, p.name, p.phone, p.email ?? '', p.zoneName ?? '', p.orders, p.duePaise / 100, p.owesPaise / 100, p.isOnline ? 'Online' : 'Offline',
          ])}
        />
      </Toolbar>
      <TableCard
        columns={['SI', 'Name', 'Contact', 'Zone', 'Total Orders', 'Pocket Balance', 'Cash In Hand', 'Availability Status', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty="No delivery partners found"
        footer={pager}
      >
        {shown.map((p, index) => (
          <tr key={p.accountId} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <NameButton name={p.name} onOpen={() => onOpen({ window: 'view', partner: p })}>
                <span className="text-xs text-slate-500">
                  {words(p.vehicleType)} {p.vehicleNumber}
                </span>
              </NameButton>
            </Cell>
            <Cell>
              <Contact phone={p.phone} email={p.email} />
            </Cell>
            <Cell>{p.zoneName ?? '—'}</Cell>
            <Cell>{count(p.orders)}</Cell>
            <Cell className="whitespace-nowrap">{rupees(p.duePaise)}</Cell>
            <Cell className="whitespace-nowrap">{rupees(p.owesPaise)}</Cell>
            <Cell>
              <div className="flex flex-wrap gap-1">
                <Pill tone={p.isOnline ? 'blue' : 'grey'}>{p.isOnline ? 'Online' : 'Offline'}</Pill>
                {!p.isActive && <AccountPill isActive={false} />}
              </div>
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Eye} label={`View ${p.name}`} onClick={() => onOpen({ window: 'view', partner: p })} />
                <IconButton icon={Ban} label={`Block ${p.name}`} tone="red" onClick={() => onOpen({ window: 'deny', partner: p })} />
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

export function DriversPage() {
  const { state, setOpen, windows } = usePartners('approved')
  return (
    <>
      <LoadState {...state}>{(partners) => <Partners partners={partners} onOpen={setOpen} />}</LoadState>
      {windows}
    </>
  )
}

/* ---------- Joining Requests ---------- */

function RequestTable({ requests, isPending, onOpen }: { requests: DeliveryPartnerDto[]; isPending: boolean; onOpen: (open: Open) => void }) {
  const [query, setQuery] = useState('')
  const [vehicle, setVehicle] = useState('')
  const vehicles = [...new Set(requests.map((p) => p.vehicleType))].sort()
  const found = requests.filter((p) => fits(p, query) && (!vehicle || p.vehicleType === vehicle))
  const { shown, start, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <Toolbar note={isPending ? 'People who applied to deliver and wait for an answer.' : 'Applications that were denied, and partners who were blocked.'}>
        <SearchBox label="Search by name or phone" value={query} onChange={setQuery} />
        <select aria-label="Vehicle type" value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={control}>
          <option value="">All vehicle types</option>
          {vehicles.map((type) => (
            <option key={type} value={type}>
              {words(type)}
            </option>
          ))}
        </select>
        <ExportButtons
          title={isPending ? 'Pending joining requests' : 'Denied delivery partners'}
          file={isPending ? 'pending-joining-requests' : 'denied-delivery-partners'}
          columns={['SI', 'Name', 'Phone', 'Email', 'Vehicle Type', 'Vehicle Number', 'Applied', 'Status', 'Reason']}
          rows={found.map((p, index) => [
            index + 1, p.name, p.phone, p.email ?? '', words(p.vehicleType), p.vehicleNumber, date(p.createdAt), words(p.status), p.rejectionReason,
          ])}
        />
      </Toolbar>
      <TableCard
        columns={['SI', 'Name', 'Contact', 'Vehicle Type', 'Applied', 'Status', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty="No requests found"
        footer={pager}
      >
        {shown.map((p, index) => (
          <tr key={p.accountId} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <NameButton name={p.name} onOpen={() => onOpen({ window: 'view', partner: p })} />
            </Cell>
            <Cell>
              <Contact phone={p.phone} email={p.email} />
            </Cell>
            <Cell>
              {words(p.vehicleType)}
              <span className="block text-xs text-slate-500">{p.vehicleNumber}</span>
            </Cell>
            <Cell className="whitespace-nowrap">{date(p.createdAt)}</Cell>
            <Cell>
              <Badge value={p.status} />
              {p.rejectionReason && <span className="mt-1 block max-w-60 text-xs text-slate-500">{p.rejectionReason}</span>}
            </Cell>
            <Cell>
              <div className="flex justify-end gap-1">
                <IconButton icon={Eye} label={`View ${p.name}`} onClick={() => onOpen({ window: 'view', partner: p })} />
                <IconButton icon={Check} label={`Approve ${p.name}`} onClick={() => onOpen({ window: 'approve', partner: p })} />
                {isPending && <IconButton icon={X} label={`Deny ${p.name}`} tone="red" onClick={() => onOpen({ window: 'deny', partner: p })} />}
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

function Requests({ status }: { status: Status }) {
  const { state, setOpen, windows } = usePartners(status)
  return (
    <>
      <LoadState {...state}>{(requests) => <RequestTable requests={requests} isPending={status === 'pending'} onOpen={setOpen} />}</LoadState>
      {windows}
    </>
  )
}

export function DriverRequestsPage() {
  const [status, setStatus] = useState<'pending' | 'rejected'>('pending')
  return (
    <div className="space-y-6">
      <div className="flex">
        <PillTabs
          value={status}
          onChange={setStatus}
          tabs={[
            { value: 'pending', label: 'Pending Delivery Man' },
            { value: 'rejected', label: 'Denied Deliveryman' },
          ]}
        />
      </div>
      {/* Keyed, so one list never shows for a moment under the other tab. */}
      <Requests key={status} status={status} />
    </div>
  )
}
