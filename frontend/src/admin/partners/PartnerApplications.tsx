import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { adminApplicationRowSchema, partnerServices, serviceNames, type PartnerService } from '@shared/contracts/partners'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { Cell, control, PillTabs, SearchBox, smallButton, TableCard, usePager } from '../look'
import { AdminPage } from '../ui'
import { api, dateTime } from './api'
import { DocumentListsEditor } from './DocumentLists'
import { ApplicationStatusPill, ReviewWindow } from './Review'

const listSchema = z.array(adminApplicationRowSchema)

const statusTabs = [
  { value: 'pending', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Sent back' },
  { value: '', label: 'All' },
] as const
type Status = (typeof statusTabs)[number]['value']

const views = [
  { value: 'applications', label: 'Applications' },
  { value: 'lists', label: 'Documents we ask for' },
] as const
type View = (typeof views)[number]['value']

/** The sign-ups that partners send from the Vendor app, and the papers they are asked for. */
export function PartnerApplications() {
  const [view, setView] = useState<View>('applications')
  // Kept on the page once opened, so a change that is not saved survives a look at the applications.
  const [wasOpened, setOpened] = useState(false)

  return (
    <AdminPage eyebrow="Global" title="Partner Applications">
      <PillTabs
        value={view}
        onChange={(next) => {
          setView(next)
          if (next === 'lists') setOpened(true)
        }}
        tabs={[...views]}
      />
      <div hidden={view !== 'applications'}>
        <Applications />
      </div>
      {wasOpened && (
        <div hidden={view !== 'lists'}>
          <DocumentListsEditor />
        </div>
      )}
    </AdminPage>
  )
}

function Applications() {
  const [status, setStatus] = useState<Status>('pending')
  const [service, setService] = useState<PartnerService | ''>('')
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()

  // The server searches, so it is asked once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 350)
    return () => clearTimeout(timer)
  }, [typed])

  const fetchRows = useCallback(() => {
    const query = new URLSearchParams({ ...(status && { status }), ...(service && { service }), ...(search && { search }) })
    return api(`/applications?${query}`, listSchema)
  }, [status, service, search])
  const state = useLoad(fetchRows)
  const close = useCallback(() => setOpen(undefined), [])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs value={status} onChange={setStatus} tabs={[...statusTabs]} />
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Service" value={service} onChange={(e) => setService(e.target.value as PartnerService | '')} className={control}>
            <option value="">All services</option>
            {partnerServices.map((id) => (
              <option key={id} value={id}>
                {serviceNames[id]}
              </option>
            ))}
          </select>
          <SearchBox label="Search name or phone" value={typed} onChange={(value) => setTyped(value.slice(0, 80))} />
        </div>
      </div>

      <LoadState {...state}>{(rows) => <Table rows={rows} onOpen={setOpen} />}</LoadState>

      {open && <ReviewWindow id={open} onClose={close} onChanged={state.reload} />}
    </div>
  )
}

function Table({ rows, onOpen }: { rows: z.infer<typeof listSchema>; onOpen: (id: string) => void }) {
  const { shown, pager } = usePager(rows)
  return (
    <TableCard
      columns={['Business', 'Service', 'Owner', 'City', 'Sent', 'Status', { label: 'Action', className: 'text-right' }]}
      isEmpty={rows.length === 0}
      empty="No applications here"
      emptyNote="Sign-ups from the Vendor app show on this page."
      footer={pager}
    >
      {shown.map((row) => (
        <tr key={row.id}>
          <Cell className="font-semibold text-slate-900">{row.businessName}</Cell>
          <Cell>{serviceNames[row.service]}</Cell>
          <Cell>
            <p>{row.ownerName}</p>
            <p className="text-xs text-slate-500">{row.phone}</p>
          </Cell>
          <Cell>{row.city}</Cell>
          <Cell>{row.submittedAt ? dateTime(row.submittedAt) : '—'}</Cell>
          <Cell>
            <ApplicationStatusPill status={row.status} />
          </Cell>
          <Cell className="text-right">
            <button type="button" className={smallButton} onClick={() => onOpen(row.id)}>
              Review
            </button>
          </Cell>
        </tr>
      ))}
    </TableCard>
  )
}
