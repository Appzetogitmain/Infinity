import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { adminApplicationRowSchema, type PartnerService } from '@shared/contracts/partners'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { Cell, PillTabs, SearchBox, smallButton, TableCard, usePager } from '../look'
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

/** The papers every partner is asked for, and those of each service. One place, because some papers count for all of them. */
export function PartnerDocuments() {
  return (
    <AdminPage eyebrow="Global" title="Partner Documents">
      <DocumentListsEditor />
    </AdminPage>
  )
}

/** A module's page with the sign-ups that its partners sent from the Vendor app. */
export const partnerSignupsPage = (service: PartnerService) =>
  function PartnerSignupsPage() {
    return <Applications service={service} />
  }

function Applications({ service }: { service: PartnerService }) {
  const [status, setStatus] = useState<Status>('pending')
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()

  // The server searches, so it is asked once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 350)
    return () => clearTimeout(timer)
  }, [typed])

  const fetchRows = useCallback(() => {
    const query = new URLSearchParams({ ...(status && { status }), service, ...(search && { search }) })
    return api(`/applications?${query}`, listSchema)
  }, [status, service, search])
  const state = useLoad(fetchRows)
  const close = useCallback(() => setOpen(undefined), [])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillTabs value={status} onChange={setStatus} tabs={[...statusTabs]} />
        <div className="flex flex-wrap items-center gap-3">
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
      columns={['Business', 'Owner', 'City', 'Sent', 'Status', { label: 'Action', className: 'text-right' }]}
      isEmpty={rows.length === 0}
      empty="No applications here"
      emptyNote="Sign-ups from the Vendor app show on this page."
      footer={pager}
    >
      {shown.map((row) => (
        <tr key={row.id}>
          <Cell className="font-semibold text-slate-900">{row.businessName}</Cell>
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
