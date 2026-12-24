import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { sessionSchema } from '@shared/contracts/admin'
import {
  documentFileKinds, documentSchema, documentStatuses, documentTypeSchema, type DocumentDto, type DocumentFileKind,
  type DocumentOwnerKind, type DocumentStatus, type DocumentTypeDto,
} from '@shared/contracts/food/documents'
import { errorSchema } from '@shared/contracts/http'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, button, control, DataTable, dateTime, Decide, Field, smallButton, Two, useAction, words } from './parts'

const owners: Record<DocumentOwnerKind, { many: string; one: string }> = {
  restaurant: { many: 'Restaurants', one: 'Restaurant' },
  driver: { many: 'Delivery partners', one: 'Partner' },
}
const kinds: Record<DocumentFileKind, string> = { image: 'Photo', pdf: 'PDF' }

function Tabs<T extends string>({ values, value, label, onChange }: {
  values: readonly T[]
  value: T
  label: (value: T) => string
  onChange: (value: T) => void
}) {
  return values.map((each) => (
    <button
      key={each}
      type="button"
      aria-pressed={each === value}
      className={`${smallButton} ${each === value ? 'bg-neutral-900 text-white hover:bg-neutral-900' : ''}`}
      onClick={() => onChange(each)}
    >
      {label(each)}
    </button>
  ))
}

/* ---------- Sign-up Documents: the papers that are asked for ---------- */

const typesSchema = z.array(documentTypeSchema)
const fetchTypes = () => api('/document-types', typesSchema)

type TypeForm = Omit<DocumentTypeDto, 'id' | 'ownerKind'>
const empty: TypeForm = { name: '', description: '', isRequired: true, isActive: true, sortOrder: 0, allowedKinds: ['image', 'pdf'] }
/** Only what the form holds: the id and who it is for are not sent with a change. */
const toForm = ({ name, description, isRequired, isActive, sortOrder, allowedKinds }: DocumentTypeDto): TypeForm => ({
  name, description, isRequired, isActive, sortOrder, allowedKinds,
})

export function SignUpDocumentsPage() {
  const state = useLoad(fetchTypes)
  const { run, busy, error } = useAction()
  const [ownerKind, setOwnerKind] = useState<DocumentOwnerKind>('restaurant')
  const [form, setForm] = useState<TypeForm>(empty)
  /** The document being changed. Without one, the form adds a new document. */
  const [editing, setEditing] = useState<string>()
  const set = (change: Partial<TypeForm>) => setForm((now) => ({ ...now, ...change }))
  const close = () => {
    setEditing(undefined)
    setForm(empty)
  }

  const save = (body: TypeForm, id?: string) =>
    run(async () => {
      // Who a document is for is chosen once, when it is added.
      if (id) await api(`/document-types/${id}`, documentTypeSchema, { method: 'PUT', body })
      else await api('/document-types', documentTypeSchema, { method: 'POST', body: { ...body, ownerKind } })
      await state.reload()
    })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await save(form, editing)) close()
  }
  const remove = ({ id, name }: DocumentTypeDto) => {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/document-types/${id}`, z.null(), { method: 'DELETE' })
      if (editing === id) close()
      await state.reload()
    })
  }

  return (
    <LoadState {...state}>
      {(types) => (
        <>
          <div className="flex flex-wrap gap-2">
            <Tabs
              values={['restaurant', 'driver'] as const}
              value={ownerKind}
              label={(kind) => owners[kind].many}
              onChange={(kind) => {
                setOwnerKind(kind)
                close()
              }}
            />
          </div>
          <Section
            title={editing ? 'Change the document' : 'Add a document'}
            note={`What ${owners[ownerKind].many.toLowerCase()} send when they sign up. Each one is approved under the document reviews.`}
          >
            <form onSubmit={(e) => void submit(e)} className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Name">
                <input required minLength={2} maxLength={60} placeholder="FSSAI licence" value={form.name} onChange={(e) => set({ name: e.target.value })} className={control} />
              </Field>
              <Field label="Note for the sender" note="Shown under the name in the app">
                <input maxLength={200} placeholder="Both sides, clearly readable" value={form.description} onChange={(e) => set({ description: e.target.value })} className={control} />
              </Field>
              <Field label="Order" note="The lowest number comes first">
                <input type="number" min={0} max={10000} required value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={control} />
              </Field>
              <fieldset className="flex flex-col gap-1 text-sm font-medium">
                <legend className="mb-1">Accepted files</legend>
                <div className="flex h-10 items-center gap-4 font-normal">
                  {documentFileKinds.map((kind) => (
                    <label key={kind} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.allowedKinds.includes(kind)}
                        onChange={(e) =>
                          set({ allowedKinds: documentFileKinds.filter((each) => (each === kind ? e.target.checked : form.allowedKinds.includes(each))) })
                        }
                      />
                      {kinds[kind]}
                    </label>
                  ))}
                </div>
                <span className="text-xs font-normal text-neutral-500">JPG or PNG photo, PDF, up to 5 MB</span>
              </fieldset>
              <label className="flex h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={form.isRequired} onChange={(e) => set({ isRequired: e.target.checked })} /> Required
              </label>
              <label className="flex h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Active
              </label>
              <div className="flex gap-2">
                <button type="submit" disabled={busy || !form.allowedKinds.length} className={button}>
                  {editing ? 'Save' : 'Add'}
                </button>
                {editing && (
                  <button type="button" className={smallButton} onClick={close}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
            <ActionError error={error} />
          </Section>
          <DataTable
            columns={['Document', 'Accepted files', 'Required', 'Order', 'Active', 'Actions']}
            rows={types
              .filter((type) => type.ownerKind === ownerKind)
              .map((type) => ({
                key: type.id,
                search: `${type.name} ${type.description}`,
                cells: [
                  <Two top={type.name} bottom={type.description} />,
                  type.allowedKinds.map((kind) => kinds[kind]).join(', '),
                  type.isRequired ? 'Required' : 'Optional',
                  type.sortOrder,
                  <Switch
                    label={`${type.name} is asked for`}
                    checked={type.isActive}
                    disabled={busy}
                    onChange={(isActive) => void save({ ...toForm(type), isActive }, type.id)}
                  />,
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={smallButton}
                      onClick={() => {
                        setEditing(type.id)
                        setForm(toForm(type))
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" disabled={busy} className={smallButton} onClick={() => remove(type)}>
                      Delete
                    </button>
                  </div>,
                ],
              }))}
          />
        </>
      )}
    </LoadState>
  )
}

/* ---------- Document Reviews and Partner Documents: the papers that were sent ---------- */

/**
 * A paper is private, so its file has no address a tab could open by itself: it is fetched with the admin's sign-in
 * and shown from memory. The API client only reads JSON and `adminSession` keeps its token to itself, so the
 * fetch is done here. It belongs in shell/session beside `upload`, as a `download`.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const shown = ['image/jpeg', 'image/png', 'application/pdf']

async function fetchFile(id: string) {
  const stored = sessionSchema.safeParse(JSON.parse(localStorage.getItem(`infinity.${adminSession.panel}.session`) ?? 'null'))
  const response = await fetch(`${API_BASE}/food/admin/documents/${id}/file`, {
    headers: stored.success ? { Authorization: `Bearer ${stored.data.token}` } : {},
  })
  if (!response.ok) {
    const failure = errorSchema.safeParse(await response.json().catch(() => undefined))
    throw new Error(failure.success ? failure.data.message : 'The file could not be opened.')
  }
  const file = await response.blob()
  // Only what the server says it keeps is shown, so a tab never runs a file as a page.
  if (!shown.includes(file.type)) throw new Error('The file could not be opened.')
  return file
}

function ViewFile({ document: { id, fileName } }: { document: DocumentDto }) {
  const { run, busy, error } = useAction()
  const open = () => {
    // The tab is opened at the click: a browser blocks a tab that opens later, after the file has arrived.
    const tab = window.open('', '_blank')
    void run(async () => {
      try {
        const url = URL.createObjectURL(await fetchFile(id))
        // The file stays in memory while the admin looks at it, not for as long as the panel is open.
        window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
        if (tab) {
          tab.location.replace(url)
        } else {
          // No tab was allowed: the file is saved instead.
          const link = Object.assign(window.document.createElement('a'), { href: url, download: fileName })
          link.click()
        }
      } catch (reason) {
        tab?.close()
        throw reason
      }
    })
  }
  return (
    <div>
      <button type="button" disabled={busy} className={smallButton} onClick={open}>
        {busy ? 'Opening…' : 'View'}
      </button>
      <ActionError error={error} />
    </div>
  )
}

const day = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' })
/** A paper is valid up to the end of its last day. */
const isOver = (date: string) => new Date(`${date}T23:59:59`) < new Date()

const listSchema = z.array(documentSchema)

function Reviews({ ownerKind }: { ownerKind: DocumentOwnerKind }) {
  const [status, setStatus] = useState<DocumentStatus>('pending')
  const fetchDocuments = useCallback(() => api(`/documents?ownerKind=${ownerKind}&status=${status}`, listSchema), [ownerKind, status])
  const state = useLoad(fetchDocuments)
  const { run, busy, error } = useAction()
  const decide = ({ id, uploadedAt }: DocumentDto, answer: Decision) =>
    run(async () => {
      try {
        // `uploadedAt` says which upload was looked at: the answer is refused if the owner has sent a new file since.
        await api(`/documents/${id}/decision`, documentSchema, { method: 'POST', body: { ...answer, uploadedAt } })
      } finally {
        await state.reload()
      }
    })

  return (
    <LoadState {...state}>
      {(documents) => (
        <>
          <ActionError error={error} />
          <DataTable
            columns={[owners[ownerKind].one, 'Document', 'Number', 'Expiry', 'Sent', 'File', 'Status', 'Action']}
            tools={<Tabs values={documentStatuses} value={status} label={words} onChange={setStatus} />}
            rows={documents.map((d) => ({
              key: d.id,
              search: `${d.ownerName} ${d.ownerPhone} ${d.typeName} ${d.number}`,
              cells: [
                <Two top={d.ownerName || '—'} bottom={d.ownerPhone} />,
                <Two top={d.typeName} bottom={d.fileName} />,
                d.number || '—',
                d.expiresOn ? <Two top={day(d.expiresOn)} bottom={isOver(d.expiresOn) ? 'Expired' : ''} /> : '—',
                dateTime(d.uploadedAt),
                <ViewFile document={d} />,
                <Two top={<Badge value={d.status} />} bottom={d.rejectionReason} />,
                <Decide busy={busy} onDecide={(answer) => void decide(d, answer)} />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

export const DocumentReviewsPage = () => <Reviews ownerKind="restaurant" />
export const PartnerDocumentsPage = () => <Reviews ownerKind="driver" />
