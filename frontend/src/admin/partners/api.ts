import type { z } from 'zod'
import { sessionSchema } from '@shared/contracts/admin'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { adminSession } from '../../shell/session'

/** A call to the partner sign-up part of the admin API, /admin/partners. */
export const api = <T extends z.ZodType>(path: string, schema: T, options?: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown }) =>
  adminSession.request(`/partners${path}`, schema, options)

export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

/* ---------- Files ---------- */

/*
 * A paper is private, so its file has no address a tab could open by itself: it is fetched with the admin's sign-in
 * and shown from memory. The API client only reads JSON and `adminSession` keeps its token to itself.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const shown = ['image/jpeg', 'image/png', 'application/pdf']

export async function fetchFile(id: string) {
  const stored = sessionSchema.safeParse(JSON.parse(localStorage.getItem(`infinity.${adminSession.panel}.session`) ?? 'null'))
  const response = await fetch(`${API_BASE}/admin/partners/documents/${id}/file`, {
    headers: stored.success ? { Authorization: `Bearer ${stored.data.token}` } : {},
  })
  if (!response.ok) {
    const failure = errorSchema.safeParse(await response.json().catch(() => undefined))
    if (!failure.success) throw new Error('The file could not be opened.')
    throw new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors)
  }
  const file = await response.blob()
  // Only what the server says it keeps is shown, so a tab never runs a file as a page.
  if (!shown.includes(file.type)) throw new Error('The file could not be opened.')
  return file
}
