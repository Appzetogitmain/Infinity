import type { z } from 'zod'
import { fileUrl } from '@shared/contracts/files'
import { ApiRequestError, createApiClient, errorSchema } from '@shared/contracts/http'

// The live server. To use a backend on your own PC, change this to
// http://localhost:5000/api/v1 and run: adb reverse tcp:5000 tcp:5000
const API_BASE = 'https://infinitysuperapp.com/api/v1'
const send = createApiClient(API_BASE)

/** The address of a photo. Photos kept on our server are stored as a path, without the address of the API. */
export const photoUrl = (image: string) => fileUrl(API_BASE, image)

/** The same for any other file kept on our server, such as the order sound. */
export const serverFileUrl = (path: string) => fileUrl(API_BASE, path)

const session = { token: '', onExpired: () => {} }

/** The token sent with every request. Empty when nobody is logged in. */
export const setToken = (token: string) => {
  session.token = token
}

/** Called when the server no longer accepts the token. */
export const onSessionExpired = (listener: () => void) => {
  session.onExpired = listener
}

/** Sends a form with a file as the logged-in user. Errors are the same as with `api`. */
export async function apiForm<T extends z.ZodType>(path: string, schema: T, form: FormData): Promise<z.infer<T>> {
  const { token } = session
  let response: Response
  try {
    // No Content-Type: it is added by itself, with the line that separates the parts.
    response = await fetch(`${API_BASE}${path}`, { body: form, headers: token ? { Authorization: `Bearer ${token}` } : {}, method: 'POST' })
  } catch (error) {
    throw new Error('Could not connect. Check your internet and try again.', { cause: error })
  }
  if (response.status === 401 && token && token === session.token) session.onExpired()
  const json = (await response.json().catch(() => undefined)) as { data?: unknown } | undefined
  const failure = errorSchema.safeParse(json)
  if (failure.success) throw new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors)
  const result = schema.safeParse(json?.data)
  if (!response.ok || !result.success) throw new ApiRequestError(response.status, 'Unexpected response from the server.', 'BAD_RESPONSE')
  return result.data
}

/** Calls the API as the logged-in user. Error messages can be shown as they are. */
export async function api<T extends z.ZodType>(
  path: string,
  schema: T,
  options: Parameters<typeof send>[2] = {}
): Promise<z.infer<T>> {
  const { token } = session
  try {
    return await send(path, schema, {
      ...options,
      headers: { ...options.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    })
  } catch (error) {
    if (!(error instanceof ApiRequestError)) {
      throw new Error('Could not connect. Check your internet and try again.', { cause: error })
    }
    if (error.status === 401 && token && token === session.token) session.onExpired()
    throw error
  }
}
