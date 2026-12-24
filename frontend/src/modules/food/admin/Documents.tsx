import { useCallback, useState } from 'react'
import { ArrowDown, ArrowUp, CircleCheck, CircleX, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import {
  documentFileKinds, documentSchema, documentStatuses, documentTypeSchema, type DocumentDto, type DocumentOwnerKind,
  type DocumentStatus, type DocumentTypeDto,
} from '@shared/contracts/food/documents'
import {
  ActionError, AddButton, box, card, Cell, Field, IconButton, PillTabs, plainButton, SearchBox, Switch, TableCard, Toolbar,
  useAction, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { answerPaper, ConfirmWindow, kinds, PaperDetails, ReasonWindow, statusNames, StatusPill, ViewFile } from './documentParts'
import { api, dateTime } from './parts'

const owners: Record<DocumentOwnerKind, { many: string; one: string }> = {
  restaurant: { many: 'Restaurants', one: 'restaurant' },
  driver: { many: 'Delivery Partners', one: 'delivery partner' },
}

/* ---------- Sign-up Documents: the papers that are asked for ---------- */

const typesSchema = z.array(documentTypeSchema)
const fetchTypes = () => api('/document-types', typesSchema)

type TypeForm = Omit<DocumentTypeDto, 'id' | 'ownerKind'>
const empty: TypeForm = {
  name: '', description: '', isRequired: true, isActive: true, sortOrder: 0, allowedKinds: ['image', 'pdf'],
  askNumber: false, numberLabel: '', askExpiry: false,
}
/** Only what can change: the id and who it is for are not sent. */
const toForm = ({
  name, description, isRequired, isActive, sortOrder, allowedKinds, askNumber, numberLabel, askExpiry,
}: DocumentTypeDto): TypeForm => ({
  name, description, isRequired, isActive, sortOrder, allowedKinds, askNumber, numberLabel, askExpiry,
})

const Toggle = ({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) => (
  <span className={`flex items-center gap-2 text-sm ${disabled ? 'text-slate-400' : 'text-slate-700'}`}>
    <Switch label={label} on={on} disabled={disabled} onChange={onChange} /> {label}
  </span>
)

export function SignUpDocumentsPage() {
  const state = useLoad(fetchTypes)
  const { run, busy, error } = useAction()
  const [ownerKind, setOwnerKind] = useState<DocumentOwnerKind>('restaurant')
  /** The document in the window. "new" is an empty form. */
  const [open, setOpen] = useState<DocumentTypeDto | 'new'>()
  const [removing, setRemoving] = useState<DocumentTypeDto>()

  const save = (body: TypeForm, id?: string) =>
    run(async () => {
      // Who a document is for is chosen once, when it is added.
      if (id) await api(`/document-types/${id}`, documentTypeSchema, { method: 'PUT', body })
      else await api('/document-types', documentTypeSchema, { method: 'POST', body: { ...body, ownerKind } })
      await state.reload()
    })
  const remove = async ({ id }: DocumentTypeDto) => {
    const isDone = await run(async () => {
      await api(`/document-types/${id}`, z.null(), { method: 'DELETE' })
      await state.reload()
    })
    if (isDone) setRemoving(undefined)
  }
  const move = (list: DocumentTypeDto[], from: number, to: number) => {
    const ids = list.map(({ id }) => id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    void run(async () => {
      await api('/document-types/order', typesSchema, { method: 'PUT', body: { ownerKind, ids } })
      await state.reload()
    })
  }

  return (
    <LoadState {...state}>
      {(types) => {
        const list = types.filter((type) => type.ownerKind === ownerKind)
        const { one } = owners[ownerKind]
        return (
          <div className="space-y-6">
            <Toolbar note={`What a new ${one} sends before you review it. Required ones must be given; switched-off ones are not asked.`}>
              <PillTabs
                value={ownerKind}
                onChange={setOwnerKind}
                tabs={(['restaurant', 'driver'] as const).map((value) => ({ value, label: owners[value].many }))}
              />
              <AddButton label="Add Document" onClick={() => setOpen('new')} />
            </Toolbar>
            {!open && !removing && <ActionError error={error} />}
            {!list.some((type) => type.isActive && type.isRequired) && (
              <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                No document is required now, so a {one} can be approved without a licence or an identity paper.
              </p>
            )}
            <div className="space-y-3">
              {!list.length && <p className={`${card} p-8 text-center text-sm text-slate-500`}>No documents. A new {one} will not be asked for any.</p>}
              {list.map((type, index) => (
                <div key={type.id} className={`${card} flex flex-col gap-3 p-4 lg:flex-row lg:items-start ${type.isActive ? '' : 'opacity-70'}`}>
                  <div className="flex shrink-0 gap-1 lg:flex-col">
                    <IconButton icon={ArrowUp} tone="grey" label={`Move ${type.name} up`} disabled={busy || index === 0} onClick={() => move(list, index, index - 1)} />
                    <IconButton icon={ArrowDown} tone="grey" label={`Move ${type.name} down`} disabled={busy || index === list.length - 1} onClick={() => move(list, index, index + 1)} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <p className="font-semibold text-slate-900">{type.name}</p>
                      <p className="text-xs text-slate-500">
                        {[
                          type.description,
                          `Sent as ${type.allowedKinds.map((kind) => (kind === 'pdf' ? 'a PDF' : 'a photo')).join(' or ')}`,
                          type.askNumber && `Number: ${type.numberLabel || `${type.name} number`}`,
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                      <Toggle label="Asked" on={type.isActive} disabled={busy} onChange={(isActive) => void save({ ...toForm(type), isActive }, type.id)} />
                      <Toggle label="Required" on={type.isRequired} disabled={busy || !type.isActive} onChange={(isRequired) => void save({ ...toForm(type), isRequired }, type.id)} />
                      <Toggle label="Ask a number" on={type.askNumber} disabled={busy} onChange={(askNumber) => void save({ ...toForm(type), askNumber }, type.id)} />
                      <Toggle label="Ask an expiry date" on={type.askExpiry} disabled={busy} onChange={(askExpiry) => void save({ ...toForm(type), askExpiry }, type.id)} />
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <IconButton icon={Pencil} label={`Edit ${type.name}`} onClick={() => setOpen(type)} />
                    <IconButton icon={Trash2} tone="red" label={`Remove ${type.name}`} disabled={busy} onClick={() => setRemoving(type)} />
                  </div>
                </div>
              ))}
            </div>
            {open && (
              <TypeWindow
                type={open === 'new' ? undefined : open}
                sortOrder={list.length}
                busy={busy}
                error={error}
                onClose={() => setOpen(undefined)}
                onSave={async (form) => {
                  if (await save(form, open === 'new' ? undefined : open.id)) setOpen(undefined)
                }}
              />
            )}
            {removing && (
              <ConfirmWindow
                title={`Remove ${removing.name}?`}
                note={`A new ${one} will not be asked for it. One that was already sent by somebody cannot be removed: switch off "Asked" instead.`}
                submit="Remove"
                busy={busy}
                error={error}
                onClose={() => setRemoving(undefined)}
                onSubmit={() => void remove(removing)}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

function TypeWindow({ type, sortOrder, busy, error, onClose, onSave }: {
  type: DocumentTypeDto | undefined
  /** Where a new one goes: after the others. */
  sortOrder: number
  busy: boolean
  error?: string
  onClose: () => void
  onSave: (form: TypeForm) => void
}) {
  const [form, setForm] = useState<TypeForm>(() => (type ? toForm(type) : { ...empty, sortOrder }))
  const set = (part: Partial<TypeForm>) => setForm((now) => ({ ...now, ...part }))
  return (
    <Window title={type ? 'Edit Document' : 'Add Document'} submit={type ? 'Update' : 'Create'} isBlocked={busy || !form.allowedKinds.length} onClose={onClose} onSubmit={() => onSave(form)}>
      <Field label="Document name (shown in the app)">
        <input autoFocus required minLength={2} maxLength={60} placeholder="Such as Shop licence" value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
      </Field>
      <Field label="Note for the sender (optional)" note="Shown under the name in the app.">
        <input maxLength={200} placeholder="Both sides, clearly readable" value={form.description} onChange={(e) => set({ description: e.target.value })} className={box} />
      </Field>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <Toggle label="Asked" on={form.isActive} onChange={(isActive) => set({ isActive })} />
        <Toggle label="Required" on={form.isRequired} disabled={!form.isActive} onChange={(isRequired) => set({ isRequired })} />
        <Toggle label="Ask a number" on={form.askNumber} onChange={(askNumber) => set({ askNumber })} />
        <Toggle label="Ask an expiry date" on={form.askExpiry} onChange={(askExpiry) => set({ askExpiry })} />
      </div>
      {form.askNumber && (
        <Field label="Number label">
          <input maxLength={60} placeholder={`${form.name || 'Document'} number`} value={form.numberLabel} onChange={(e) => set({ numberLabel: e.target.value })} className={box} />
        </Field>
      )}
      <fieldset className="space-y-2 text-sm font-medium text-slate-700">
        <legend>Accepted files</legend>
        <div className="flex gap-6 font-normal">
          {documentFileKinds.map((kind) => (
            <label key={kind} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.allowedKinds.includes(kind)}
                onChange={(e) => set({ allowedKinds: documentFileKinds.filter((each) => (each === kind ? e.target.checked : form.allowedKinds.includes(each))) })}
                className="size-4"
              />
              {kinds[kind]}
            </label>
          ))}
        </div>
        <p className="text-xs font-normal text-slate-500">JPG or PNG photo, or PDF, up to 5 MB.</p>
      </fieldset>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Document Reviews and Partner Documents: the papers that were sent ---------- */

const listSchema = z.array(documentSchema)

/** Puts the papers of one owner together. The one who sent last comes first. */
function byOwner(documents: DocumentDto[]) {
  const groups = new Map<string, DocumentDto[]>()
  for (const paper of documents) groups.set(paper.ownerId, [...(groups.get(paper.ownerId) ?? []), paper])
  return [...groups.values()]
}

function Reviews({ ownerKind, note }: { ownerKind: DocumentOwnerKind; note: string }) {
  const [status, setStatus] = useState<DocumentStatus>('pending')
  const [query, setQuery] = useState('')
  const [rejecting, setRejecting] = useState<DocumentDto>()
  const fetchDocuments = useCallback(() => api(`/documents?ownerKind=${ownerKind}&status=${status}`, listSchema), [ownerKind, status])
  const state = useLoad(fetchDocuments)
  const { run, busy, error } = useAction()
  const answer = (papers: DocumentDto[], decision: Decision) =>
    run(async () => {
      try {
        for (const paper of papers) await answerPaper(paper, decision)
      } finally {
        await state.reload()
      }
    })

  return (
    <div className="space-y-6">
      <Toolbar note={note}>
        <PillTabs value={status} onChange={setStatus} tabs={documentStatuses.map((value) => ({ value, label: statusNames[value] }))} />
        <SearchBox label="Search name, phone or document" value={query} onChange={setQuery} />
        <button type="button" aria-label="Refresh" title="Refresh" className={plainButton} onClick={() => void state.reload()}>
          <RefreshCw className="size-4" />
        </button>
      </Toolbar>
      {!rejecting && <ActionError error={error} />}
      <LoadState {...state}>
        {(documents) => {
          const wanted = query.trim().toLowerCase()
          // While another list loads, the old one is still here: its papers have another status.
          const groups = byOwner(
            documents.filter((d) => d.status === status && `${d.ownerName} ${d.ownerPhone} ${d.typeName} ${d.number}`.toLowerCase().includes(wanted))
          )
          if (!groups.length) return <p className={`${card} p-10 text-center text-sm text-slate-500`}>No {statusNames[status].toLowerCase()} documents.</p>
          return groups.map((papers) => {
            const [first] = papers
            if (!first) return null
            return (
              <section key={first.ownerId} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-slate-900">{first.ownerName || `Unnamed ${owners[ownerKind].one}`}</h2>
                    <p className="text-xs text-slate-500">
                      {first.ownerPhone} · sent {dateTime(first.uploadedAt)}
                    </p>
                  </div>
                  {status === 'pending' && papers.length > 1 && (
                    <button type="button" disabled={busy} className={plainButton} onClick={() => void answer(papers, { decision: 'approve' })}>
                      <CircleCheck className="size-4 text-emerald-600" /> Approve all {papers.length}
                    </button>
                  )}
                </div>
                <TableCard columns={['Document', 'Number and expiry', 'File', 'Status', { label: 'Action', className: 'text-right' }]}>
                  {papers.map((paper) => (
                    <tr key={paper.id} className="align-top hover:bg-slate-50/80">
                      <Cell className="font-medium whitespace-nowrap text-slate-900">{paper.typeName}</Cell>
                      <Cell>
                        <PaperDetails paper={paper} />
                      </Cell>
                      <Cell>
                        <ViewFile paper={paper} />
                      </Cell>
                      <Cell className="space-y-1">
                        <StatusPill status={paper.status} />
                        {paper.reviewedAt && <p className="text-xs text-slate-500">Reviewed {dateTime(paper.reviewedAt)}</p>}
                        {paper.rejectionReason && <p className="text-xs text-rose-600">Reason: {paper.rejectionReason}</p>}
                      </Cell>
                      <Cell>
                        <div className="flex justify-end gap-2">
                          {paper.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setRejecting(paper)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <CircleX className="size-4" /> Reject
                            </button>
                          )}
                          {paper.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void answer([paper], { decision: 'approve' })}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CircleCheck className="size-4" /> Approve
                            </button>
                          )}
                        </div>
                      </Cell>
                    </tr>
                  ))}
                </TableCard>
              </section>
            )
          })
        }}
      </LoadState>
      {rejecting && (
        <ReasonWindow
          title={`Reject ${rejecting.typeName}`}
          note={`${rejecting.ownerName || 'The sender'} sees this reason and can send the document again.`}
          placeholder="Such as: the photo is blurry, please send a clear one"
          submit="Reject"
          busy={busy}
          error={error}
          onClose={() => setRejecting(undefined)}
          onSubmit={async (reason) => {
            if (await answer([rejecting], { decision: 'reject', reason })) setRejecting(undefined)
          }}
        />
      )}
    </div>
  )
}

export const DocumentReviewsPage = () => (
  <Reviews ownerKind="restaurant" note="Documents sent by restaurants. An approved restaurant keeps taking orders while a document waits." />
)
export const PartnerDocumentsPage = () => (
  <Reviews ownerKind="driver" note="Documents sent by delivery partners. Their account is approved separately, under Joining Requests." />
)
