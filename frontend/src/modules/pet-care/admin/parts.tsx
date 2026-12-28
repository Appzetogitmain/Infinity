import type { ReactNode } from 'react'
import type { z } from 'zod'
import { sessionSchema } from '@shared/contracts/admin'
import { errorSchema, ApiRequestError } from '@shared/contracts/http'
import type { AdminProviderDto } from '@shared/contracts/pet-care/admin'
import { documentSchema, type DocumentDto, type DocumentKind } from '@shared/contracts/pet-care/partner'
import { ActionError, Pill, smallButton, useAction, type Tone } from '../../../admin/look'
import { adminSession } from '../../../shell/session'

export { dateTime, inForm, rupees, toBps, toPaise } from '../../../admin/kit'

export const api = <T extends z.ZodType>(path: string, schema: T, options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH'; body?: unknown }) =>
  adminSession.moduleRequest('pet-care', path, schema, options)

/** "2026-12-24" → "24 Dec 2026" */
export const day = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })

const statuses: Record<AdminProviderDto['approvalStatus'], [string, Tone]> = {
  pending: ['Pending', 'amber'], approved: ['Approved', 'green'], rejected: ['Rejected', 'red'],
}
export const StatusPill = ({ value }: { value: AdminProviderDto['approvalStatus'] }) => <Pill tone={statuses[value][1]}>{statuses[value][0]}</Pill>

/** Two lines in one cell. */
export const Two = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <div>
    <div className="font-semibold text-slate-900">{top}</div>
    <div className="text-xs text-slate-500">{bottom}</div>
  </div>
)

/* ---------- Papers ---------- */

/*
 * A paper is private, so its file has no address a tab could open by itself: it is fetched with the admin's sign-in and
 * shown from memory. The API client only sends and reads JSON and `adminSession` keeps its token to itself, so it is done here.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const shown = ['image/jpeg', 'image/png', 'application/pdf']

async function call(path: string, body?: FormData) {
  const stored = sessionSchema.safeParse(JSON.parse(localStorage.getItem(`infinity.${adminSession.panel}.session`) ?? 'null'))
  const response = await fetch(`${API_BASE}/pet-care/admin${path}`, {
    method: body ? 'POST' : 'GET',
    headers: stored.success ? { Authorization: `Bearer ${stored.data.token}` } : {},
    body,
  })
  if (response.ok) return response
  const failure = errorSchema.safeParse(await response.json().catch(() => undefined))
  if (!failure.success) throw new Error('The file could not be opened or sent.')
  throw new ApiRequestError(response.status, failure.data.fieldErrors?.file ?? failure.data.message, failure.data.code)
}

/** Adds a paper for a partner whose phone cannot send files. */
export async function sendPaper(providerId: string, kind: DocumentKind, file: File) {
  const form = new FormData()
  form.append('kind', kind)
  form.append('file', file)
  const response = await call(`/providers/${providerId}/documents`, form)
  return documentSchema.parse((await response.json()).data)
}

export function ViewFile({ paper: { id, fileName } }: { paper: DocumentDto }) {
  const { run, busy, error } = useAction()
  const open = () => {
    // The tab is opened at the click: a browser blocks a tab that opens later, after the file has arrived.
    const tab = window.open('', '_blank')
    void run(async () => {
      try {
        const file = await (await call(`/documents/${id}/file`)).blob()
        // Only what the server says it keeps is shown, so a tab never runs a file as a page.
        if (!shown.includes(file.type)) throw new Error('The file could not be opened.')
        const url = URL.createObjectURL(file)
        // The file stays in memory while the admin looks at it, not for as long as the panel is open.
        window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
        // Without a tab the file is saved instead.
        if (tab) tab.location.replace(url)
        else Object.assign(document.createElement('a'), { href: url, download: fileName }).click()
      } catch (reason) {
        tab?.close()
        throw reason
      }
    })
  }
  return (
    <div>
      <button type="button" disabled={busy} title={fileName} className={smallButton} onClick={open}>
        {busy ? 'Opening…' : 'View file'}
      </button>
      <ActionError error={error} />
    </div>
  )
}
