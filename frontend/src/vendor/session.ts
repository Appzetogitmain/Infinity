import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import { accountSchema, accountSessionSchema, otpSentSchema, type AccountDto } from '@shared/contracts/accounts'
import { uploadedFileSchema } from '@shared/contracts/files'
import { ApiRequestError, createApiClient, errorSchema } from '@shared/contracts/http'

/** The sign-in of a partner on the web: the same phone number and code as in the Vendor app. */

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const client = createApiClient(API_BASE)
const KEY = 'infinity.vendor.session'
const savedSchema = z.object({ token: z.string(), account: accountSchema })
const uploadedSchema = z.object({ success: z.literal(true), data: uploadedFileSchema })
const listeners = new Set<() => void>()

const read = () => {
  const stored = savedSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  return stored.success ? stored.data : undefined
}
function write(value?: z.infer<typeof savedSchema>) {
  if (value) localStorage.setItem(KEY, JSON.stringify(value))
  else localStorage.removeItem(KEY)
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener) // signed out in another tab
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}
const authorization = (): Record<string, string> => {
  const token = read()?.token
  return token ? { Authorization: `Bearer ${token}` } : {}
}
/** The server no longer accepts the token, for example because the account was blocked. */
function leaveOn401(error: unknown): never {
  if (error instanceof ApiRequestError && error.status === 401) write()
  throw error
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH'
  body?: unknown
  /** The same for each try of one request, so a repeated try does not do it twice. */
  key?: string
}

/** Calls the API as the signed-in partner. Error messages can be shown as they are. */
export const vendorApi = <T extends z.ZodType>(path: string, schema: T, { key, ...options }: Options = {}): Promise<z.infer<T>> =>
  client(path, schema, { ...options, headers: { ...authorization(), ...(key ? { 'Idempotency-Key': key } : {}) } }).catch(leaveOn401)

/** Sends a photo in the field "file" and gives the path to save. The API client only sends JSON. */
export async function vendorUpload(path: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  const response = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: authorization(), body: form })
  const json: unknown = await response.json().catch(() => undefined)
  const saved = uploadedSchema.safeParse(json)
  if (saved.success) return saved.data.data.path
  const failure = errorSchema.safeParse(json)
  if (!failure.success) throw new Error('The photo could not be saved. Choose one up to 5 MB.')
  return leaveOn401(new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors))
}

export function useVendor(): AccountDto | undefined {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY))
  return raw ? read()?.account : undefined
}

export const sendCode = (phone: string) => client('/accounts/partner/otp', otpSentSchema, { method: 'POST', body: { phone } })
export async function signIn(phone: string, code: string) {
  const { token, account } = await client('/accounts/partner/login', accountSessionSchema, { method: 'POST', body: { phone, code } })
  write({ token, account })
}
export async function signOut() {
  // Signed out here even if the server cannot be reached.
  await vendorApi('/accounts/logout', z.null(), { method: 'POST' }).catch(() => {})
  write()
}
