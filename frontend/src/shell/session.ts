import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import { sessionSchema, staffSchema, type LoginInput, type Staff } from '@shared/contracts/admin'
import { fileUrl, uploadedFileSchema } from '@shared/contracts/files'
import { ApiRequestError, createApiClient, errorSchema } from '@shared/contracts/http'

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const client = createApiClient(API_BASE)

/** For what needs no login. */
export const publicRequest = client

/** The address of a photo. Photos kept on our server are stored as a path, without the address of the API. */
export const photoUrl = (image: string) => fileUrl(API_BASE, image)

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; headers?: Record<string, string> }
const uploadedSchema = z.object({ success: z.literal(true), data: uploadedFileSchema })

/** The API client and sign-in of one panel. Admin and developer never share a session. */
function createSession(panel: 'admin' | 'developer') {
  const key = `infinity.${panel}.session`
  const listeners = new Set<() => void>()

  const read = () => {
    const stored = sessionSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'))
    return stored.success ? stored.data : undefined
  }
  const write = (value?: z.infer<typeof sessionSchema>) => {
    if (value) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
    listeners.forEach((listener) => listener())
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    window.addEventListener('storage', listener) // signed out in another tab
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', listener)
    }
  }

  async function send<T extends z.ZodType>(path: string, schema: T, options: Options = {}) {
    const token = read()?.token
    try {
      return await client(path, schema, {
        ...options,
        headers: { ...options.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      })
    } catch (error) {
      if (token && error instanceof ApiRequestError && error.status === 401) write()
      throw error
    }
  }

  const request = <T extends z.ZodType>(path: string, schema: T, options?: Options) =>
    send(`/${panel}${path}`, schema, options)

  return {
    panel,
    request,
    /** The part of a module's API that belongs to this panel, such as /food/admin/orders. */
    moduleRequest: <T extends z.ZodType>(module: string, path: string, schema: T, options?: Options) =>
      send(`/${module}/${panel}${path}`, schema, options),
    /**
     * Keeps a photo on the server and returns the path to save with the thing it belongs to.
     * `folder` says what it is for, such as "food/banners". The API client only sends JSON, so this sends the file itself.
     */
    async upload(file: File, folder: string) {
      const token = read()?.token
      const form = new FormData()
      form.append('folder', folder)
      form.append('file', file)
      const response = await fetch(`${API_BASE}/files`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      })
      const json: unknown = await response.json().catch(() => undefined)
      const failure = errorSchema.safeParse(json)
      if (failure.success) {
        if (token && response.status === 401) write()
        throw new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors)
      }
      const saved = uploadedSchema.safeParse(json)
      if (!saved.success) throw new ApiRequestError(response.status, 'The photo could not be saved.', 'BAD_RESPONSE')
      return saved.data.data.path
    },
    /** The signed-in account, or undefined. Re-renders on sign-in and sign-out. */
    useUser(): Staff | undefined {
      const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key))
      const user = raw ? staffSchema.safeParse(read()?.user) : undefined
      return user?.success ? user.data : undefined
    },
    async login(input: LoginInput) {
      write(
        await client(`/${panel}/auth/login`, sessionSchema, { method: 'POST', body: input })
      )
    },
    async logout() {
      // Signed out here even if the server cannot be reached.
      await request('/auth/logout', sessionSchema.nullable(), { method: 'POST' }).catch(() => {})
      write()
    },
  }
}

export type Session = ReturnType<typeof createSession>
export const adminSession = createSession('admin')
export const developerSession = createSession('developer')
