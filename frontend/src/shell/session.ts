import { useSyncExternalStore } from 'react'
import type { z } from 'zod'
import { sessionSchema, staffSchema, type LoginInput, type Staff } from '@shared/contracts/admin'
import { ApiRequestError, createApiClient } from '@shared/contracts/http'

const client = createApiClient(import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1')

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH'; body?: unknown; headers?: Record<string, string> }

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
