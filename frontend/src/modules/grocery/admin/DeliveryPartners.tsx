import { useCallback, useState, type ReactNode } from 'react'
import { Ban, Check, Eye, X } from 'lucide-react'
import { z } from 'zod'
import { driverSchema, type Decision, type DriverDto } from '@shared/contracts/accounts'
import { box, Cell, control, ExportButton, Field, IconButton, Pill, PillTabs, SearchBox, StatCards, TableCard, Toolbar, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, dateTime, downloadCsv, Note, useAction, words } from './parts'

/*
 * Delivery partners are shared by all modules, so they come from the common list and not from the Grocery API.
 * No Grocery order has a delivery partner yet: stores deliver their own orders. So nothing here counts orders or cash.
 */

const listSchema = z.array(driverSchema)
/** The server sends at most this many partners of one status. */
const MOST_ROWS = 200

function useDrivers(status: DriverDto['status']) {
  const fetchRows = useCallback(() => adminSession.request(`/drivers?status=${status}`, listSchema), [status])
  const state = useLoad(fetchRows)
  const { run, busy, error } = useAction()
  const decide = (driver: DriverDto, body: Decision) =>
    run(async () => {
      await adminSession.request(`/drivers/${driver.accountId}/decision`, driverSchema, { method: 'POST', body })
      await state.reload()
    })
  return { state, busy, error, decide }
}

const find = (drivers: DriverDto[], query: string) =>
  drivers.filter((d) => `${d.name} ${d.phone} ${d.vehicleNumber}`.toLowerCase().includes(query.trim().toLowerCase()))
const exportRows = (file: string, drivers: DriverDto[]) =>
  downloadCsv(
    file,
    ['Name', 'Phone', 'Vehicle type', 'Vehicle number', 'Applied', 'Status', 'Reason'],
    drivers.map((d) => [d.name, d.phone, words(d.vehicleType), d.vehicleNumber, dateTime(d.createdAt), d.status, d.rejectionReason])
  )

const Availability = ({ driver }: { driver: DriverDto }) => (
  <Pill tone={driver.isOnline ? 'green' : 'grey'}>{driver.isOnline ? 'Online' : 'Offline'}</Pill>
)

function DetailsWindow({ driver, onClose }: { driver: DriverDto; onClose: () => void }) {
  const lines = [
    ['Name', driver.name],
    ['Phone', driver.phone],
    ['Vehicle type', words(driver.vehicleType)],
    ['Vehicle number', driver.vehicleNumber || 'Not given'],
    ['Applied', dateTime(driver.createdAt)],
    ['Status', words(driver.status)],
    ...(driver.rejectionReason ? [['Reason', driver.rejectionReason]] : []),
  ]
  return (
    <Window title="Delivery Partner Details" onClose={onClose}>
      <dl className="grid gap-4 sm:grid-cols-2">
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-semibold text-slate-500">{label}</dt>
            <dd className="mt-1 font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </Window>
  )
}

/** Asks for the reason the partner will read. */
function RejectWindow({
  title,
  note,
  submit,
  busy,
  error,
  onReject,
  onClose,
}: {
  title: string
  note: string
  submit: string
  busy: boolean
  error?: string
  onReject: (reason: string) => void
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  return (
    <Window title={title} submit={submit} isBlocked={busy || reason.trim().length < 3} onSubmit={() => onReject(reason.trim())} onClose={onClose}>
      <p className="text-slate-600">{note}</p>
      <Field label="Reason for rejection">
        <textarea rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Delivery Partners ---------- */

export function DeliveryPartnersPage() {
  const { state, busy, error, decide } = useDrivers('approved')
  const [query, setQuery] = useState('')
  const [viewed, setViewed] = useState<DriverDto>()
  const [stopping, setStopping] = useState<DriverDto>()

  return (
    <LoadState {...state}>
      {(drivers) => (
        <PartnerTable
          drivers={drivers}
          query={query}
          onQuery={setQuery}
          onView={setViewed}
          onStop={setStopping}
        >
          {viewed && <DetailsWindow driver={viewed} onClose={() => setViewed(undefined)} />}
          {stopping && (
            <RejectWindow
              title="Take Back Approval"
              note={`${stopping.name} goes offline and can take no new jobs in any module, until you approve them again under Join Requests.`}
              submit="Take back"
              busy={busy}
              error={error}
              onReject={(reason) => void decide(stopping, { decision: 'reject', reason }).then((ok) => ok && setStopping(undefined))}
              onClose={() => setStopping(undefined)}
            />
          )}
        </PartnerTable>
      )}
    </LoadState>
  )
}

function PartnerTable({
  drivers,
  query,
  onQuery,
  onView,
  onStop,
  children,
}: {
  drivers: DriverDto[]
  query: string
  onQuery: (query: string) => void
  onView: (driver: DriverDto) => void
  onStop: (driver: DriverDto) => void
  children: ReactNode
}) {
  const found = find(drivers, query)
  const { shown, start, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Approved partners', value: drivers.length },
          { label: 'Online now', value: drivers.filter((d) => d.isOnline).length },
        ]}
      />
      <Toolbar note="Delivery partners work for all modules. Stores deliver their own Grocery orders today, so no order or cash is with a partner.">
        <SearchBox label="Search by name or phone" value={query} onChange={onQuery} />
        <ExportButton disabled={!found.length} onClick={() => exportRows('delivery-partners', found)} />
      </Toolbar>
      <TableCard
        columns={['SI', 'Name', 'Contact', 'Vehicle', 'Joined', 'Availability', 'Action']}
        isEmpty={!found.length}
        empty="No delivery partners found"
        footer={pager}
      >
        {shown.map((driver, index) => (
          <tr key={driver.accountId} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell className="font-semibold text-slate-900">{driver.name}</Cell>
            <Cell>{driver.phone}</Cell>
            <Cell>
              {words(driver.vehicleType)}
              <p className="text-xs text-slate-500">{driver.vehicleNumber}</p>
            </Cell>
            <Cell>{dateTime(driver.createdAt)}</Cell>
            <Cell>
              <Availability driver={driver} />
            </Cell>
            <Cell>
              <IconButton icon={Eye} label={`View ${driver.name}`} onClick={() => onView(driver)} />
              <IconButton icon={Ban} label={`Take back approval of ${driver.name}`} tone="red" onClick={() => onStop(driver)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
      {drivers.length === MOST_ROWS && <Note>Only the newest {MOST_ROWS} partners are shown.</Note>}
      {children}
    </div>
  )
}

/* ---------- Join Requests ---------- */

export function JoinRequestsPage() {
  const [tab, setTab] = useState<'pending' | 'rejected'>('pending')
  const { state, busy, error, decide } = useDrivers(tab)
  const [query, setQuery] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [viewed, setViewed] = useState<DriverDto>()
  const [denied, setDenied] = useState<DriverDto>()

  const approve = (driver: DriverDto) => {
    if (window.confirm(`Approve the request of ${driver.name}? They can then take jobs in every module that has them.`)) {
      void decide(driver, { decision: 'approve' })
    }
  }

  return (
    <div className="space-y-6">
      <PillTabs
        value={tab}
        onChange={(next) => {
          setTab(next)
          setQuery('')
          setVehicle('')
        }}
        tabs={[
          { value: 'pending', label: 'Pending Requests' },
          { value: 'rejected', label: 'Denied Requests' },
        ]}
      />
      {!denied && <ActionError error={error} />}
      <LoadState {...state}>
        {(loaded) => {
          // While the other tab loads, the rows of this one are still here.
          const drivers = loaded.filter((d) => d.status === tab)
          const found = find(drivers, query).filter((d) => !vehicle || d.vehicleType === vehicle)
          return (
            <>
              <Toolbar note="People who applied in the delivery app. An approved partner works for all modules.">
                <SearchBox label="Search by name or phone" value={query} onChange={setQuery} />
                <select aria-label="Vehicle type" value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={control}>
                  <option value="">All vehicles</option>
                  {[...new Set(drivers.map((d) => d.vehicleType))].map((type) => (
                    <option key={type} value={type}>
                      {words(type)}
                    </option>
                  ))}
                </select>
                <ExportButton disabled={!found.length} onClick={() => exportRows(`delivery-requests-${tab}`, found)} />
              </Toolbar>
              <TableCard
                columns={['SI', 'Name', 'Contact', 'Vehicle Type', 'Applied', 'Status', 'Action']}
                isEmpty={!found.length}
                empty="No requests found"
              >
                {found.map((driver, index) => (
                  <tr key={driver.accountId} className="hover:bg-slate-50/80">
                    <Cell>{index + 1}</Cell>
                    <Cell className="font-semibold text-slate-900">{driver.name}</Cell>
                    <Cell>{driver.phone}</Cell>
                    <Cell>
                      {words(driver.vehicleType)}
                      <p className="text-xs text-slate-500">{driver.vehicleNumber}</p>
                    </Cell>
                    <Cell>{dateTime(driver.createdAt)}</Cell>
                    <Cell>
                      <Pill tone={driver.status === 'pending' ? 'amber' : 'red'}>{words(driver.status)}</Pill>
                      {driver.rejectionReason && <p className="mt-1 max-w-xs text-xs text-slate-500">{driver.rejectionReason}</p>}
                    </Cell>
                    <Cell className="whitespace-nowrap">
                      <IconButton icon={Eye} label={`View ${driver.name}`} onClick={() => setViewed(driver)} />
                      <IconButton icon={Check} label={`Approve ${driver.name}`} disabled={busy} onClick={() => approve(driver)} />
                      {tab === 'pending' && (
                        <IconButton icon={X} label={`Deny ${driver.name}`} tone="red" disabled={busy} onClick={() => setDenied(driver)} />
                      )}
                    </Cell>
                  </tr>
                ))}
              </TableCard>
            </>
          )
        }}
      </LoadState>
      {viewed && <DetailsWindow driver={viewed} onClose={() => setViewed(undefined)} />}
      {denied && (
        <RejectWindow
          title="Deny Request"
          note={`Deny the join request of ${denied.name}? They read the reason in the app and can apply again.`}
          submit="Deny"
          busy={busy}
          error={error}
          onReject={(reason) => void decide(denied, { decision: 'reject', reason }).then((ok) => ok && setDenied(undefined))}
          onClose={() => setDenied(undefined)}
        />
      )}
    </div>
  )
}
