import type { z } from 'zod'
import { ApiRequestError, createApiClient } from '@shared/contracts/http'

// The live server. To use a backend on your own PC, change this to
// http://localhost:5000/api/v1 and run: adb reverse tcp:5000 tcp:5000
export const API_BASE = 'https://infinitysuperaap.com/api/v1'
const send = createApiClient(API_BASE)

const session = { token: '', onExpired: () => {} }

/** The token sent with every request. Empty when nobody is logged in. */
export const setToken = (token: string) => {
  session.token = token
}

/** Called when the server no longer accepts the token. */
export const onSessionExpired = (listener: () => void) => {
  session.onExpired = listener
}

/** Calls the API as the logged-in driver. Error messages can be shown as they are. */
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
