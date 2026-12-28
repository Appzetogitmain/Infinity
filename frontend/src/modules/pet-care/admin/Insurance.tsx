import { useState } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { speciesNames } from '@shared/contracts/pet-care'
import { adminCoverSchema, adminReferralSchema, leadNumber, type AdminCover, type AdminReferral, type Cover, type CoverState, type LeadState } from '@shared/contracts/pet-care/insurance'
import { ActionError, box, button, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { has, right } from './Orders'
import { api, dateTime, day, Two } from './parts'

const pageWords: Record<CoverState, [string, Tone]> = { waiting: ['To read', 'amber'], approved: ['Approved', 'green'], refused: ['Refused', 'red'] }
const leadWords: Record<LeadState, [string, Tone]> = {
  sent: ['Sent', 'amber'], received: ['Received', 'blue'], contacted: ['Contacted', 'blue'], closed: ['Closed', 'grey'], withdrawn: ['Withdrawn', 'red'],
}
const loadPages = () => api('/insurance-pages', z.array(adminCoverSchema))
const loadReferrals = () => api('/insurance-referrals', z.array(adminReferralSchema))

/** The texts of the partners, which our team reads first, and the contacts without any details of the owners. */
export function InsurancePage() {
  const [tab, setTab] = useState<'pages' | 'referrals'>('pages')
  const tabs = <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'pages', label: 'Texts' }, { value: 'referrals', label: 'Contacts' }]} />
  return <div className="space-y-6">{tabs}{tab === 'pages' ? <Pages /> : <Referrals />}</div>
}

function Pages() {
  const state = useLoad(loadPages)
  const [open, setOpen] = useState<string>()
  // What has to be read stands first.
  const rows = [...(state.data ?? [])].sort((a, b) => Number(b.status === 'waiting') - Number(a.status === 'waiting'))
  const { shown, pager } = usePager(rows)
  const opened = rows.find(({ provider }) => provider.id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Customers see a text and a new name only after you have approved them. What was approved before stays until then. A company without a valid licence is hidden by itself." />
          <TableCard columns={['Company', 'Licence', 'Sent', 'Last text', 'Customers', right]} isEmpty={!rows.length} empty="No Data Found" emptyNote="No insurance company has sent a text yet" footer={pager}>
            {shown.map((one) => (
              <tr key={one.provider.id} className="hover:bg-slate-50/80">
                <Cell><Two top={one.provider.name} bottom={one.provider.phone} /></Cell>
                <Cell><Two top={one.provider.registrationNumber} bottom={one.provider.registrationUntil ? `Until ${day(one.provider.registrationUntil)}` : ''} /></Cell>
                <Cell>{dateTime(one.sentAt)}</Cell>
                <Cell><Pill tone={pageWords[one.status][1]}>{pageWords[one.status][0]}</Pill></Cell>
                <Cell>{one.isShown ? <Pill tone="green">Shown</Pill> : <Pill>Not shown</Pill>}</Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(one.provider.id)}>{one.status === 'waiting' ? 'Read' : 'Details'}</button></Cell>
              </tr>
            ))}
          </TableCard>
          {/* A newer text opens as a new window, so an answer always belongs to the text that is shown. */}
          {opened && <TextWindow key={`${opened.sentAt} ${opened.provider.name}`} page={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const fields: [string, (cover: Cover) => string][] = [
  ['Covered', (c) => c.covered], ['Not covered', (c) => c.notCovered], ['Waiting periods', (c) => c.waitingPeriods], ['Animals', (c) => c.species.map((kind) => speciesNames[kind]).join(', ')],
  ['Questions', (c) => c.supportPhone], ['Claims', (c) => [c.claimsPhone, c.claimsEmail].filter(Boolean).join(', ')], ['Website', (c) => c.website], ['Text for the regulator', (c) => c.regulatorText],
]

function TextWindow({ page: p, onClose, onChanged }: { page: AdminCover; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState<string>()
  const before = p.status === 'approved' ? null : p.approved
  const answer = async (decision: Decision) => {
    const isDone = await run(async () => {
      try {
        await api(`/insurance-pages/${p.provider.id}/decision`, adminCoverSchema, { method: 'POST', body: { ...decision, sentAt: p.sentAt, name: p.provider.name } })
      } finally {
        await onChanged()
      }
    })
    if (isDone) onClose()
  }
  return (
    <Window wide title={p.provider.name} note={`Sent ${dateTime(p.sentAt)}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={pageWords[p.status][1]}>{pageWords[p.status][0]}</Pill>
        {p.refusalReason && <span className="text-xs text-rose-600">{p.refusalReason}</span>}
      </div>
      {p.approvedName !== null && p.approvedName !== p.provider.name && (
        <p className="text-slate-900"><Pill tone="amber">New name</Pill> Customers see now: {p.approvedName}. The new name is shown once you approve it. Look at the licence first.</p>
      )}
      {fields.map(([name, of]) => {
        const [now, old] = [of(p.latest), before && of(before)]
        return (
          <div key={name} className="space-y-1">
            <h3 className="text-slate-500">{name}{old !== null && old !== now && <span className="ml-2"><Pill tone="amber">Changed</Pill></span>}</h3>
            <p className="font-medium break-words whitespace-pre-line text-slate-900">{now || 'Nothing'}</p>
            {old !== null && old !== now && <p className="break-words whitespace-pre-line text-slate-500">Customers see now: {old || 'Nothing'}</p>}
          </div>
        )
      })}
      {p.status === 'waiting' && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="text-slate-500">Approve only facts about the cover. Refuse a text that calls itself the best, compares companies, names a price or promises that a claim is paid.</p>
          {reason !== undefined && (
            <Field label="Reason" note="The partner reads this in the Vendor app and can send a new text.">
              <textarea autoFocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
            </Field>
          )}
          <ActionError error={error} />
          <div className="flex flex-wrap justify-end gap-3">
            {reason !== undefined ? (
              <>
                <button type="button" className={plainButton} disabled={busy} onClick={() => setReason(undefined)}>Back</button>
                <button type="button" className={button} disabled={busy || reason.trim().length < 3} onClick={() => void answer({ decision: 'reject', reason: reason.trim() })}>{busy ? 'Saving…' : 'Refuse the text'}</button>
              </>
            ) : (
              <>
                <button type="button" className={plainButton} disabled={busy} onClick={() => setReason('')}>Refuse</button>
                <button type="button" className={button} disabled={busy} onClick={() => void answer({ decision: 'approve' })}>{busy ? 'Saving…' : 'Approve'}</button>
              </>
            )}
          </div>
        </div>
      )}
    </Window>
  )
}

const deletion = ({ status, withdrawnAt, partnerDeletedAt }: AdminReferral) =>
  status !== 'withdrawn' ? '' : partnerDeletedAt ? `Deleted ${dateTime(partnerDeletedAt)}` : `Not confirmed. Withdrawn ${withdrawnAt ? dateTime(withdrawnAt) : ''}`

function Referrals() {
  const state = useLoad(loadReferrals)
  const [search, setSearch] = useState('')
  const [toDelete, setToDelete] = useState(false)
  const found = (state.data ?? []).filter((r) => (!toDelete || (r.status === 'withdrawn' && !r.partnerDeletedAt)) && has(search, r.petName, r.partner.name, r.partner.phone, leadNumber(r.id)))
  const { shown, pager } = usePager(found)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Contacts that owners agreed to. The details of the owner are only for the company, so they are not shown here. Call a company that does not confirm a deletion.">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={toDelete} onChange={(e) => setToDelete(e.target.checked)} />
              Deletion not confirmed
            </label>
            <SearchBox label="Search by pet, company or number" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Number', 'Pet', 'Company', 'Sent', 'Status', 'Deletion']} isEmpty={!found.length} empty="No Data Found" emptyNote={search || toDelete ? 'Nothing matches your search' : 'Nobody has asked for a contact yet'} footer={pager}>
            {shown.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/80">
                <Cell>{leadNumber(r.id)}</Cell>
                <Cell>{r.petName}</Cell>
                <Cell><Two top={r.partner.name} bottom={r.partner.phone} /></Cell>
                <Cell>{dateTime(r.createdAt)}</Cell>
                <Cell><Pill tone={leadWords[r.status][1]}>{leadWords[r.status][0]}</Pill></Cell>
                <Cell>{deletion(r)}</Cell>
              </tr>
            ))}
          </TableCard>
        </div>
      )}
    </LoadState>
  )
}
