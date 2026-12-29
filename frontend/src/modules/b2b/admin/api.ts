import { z } from 'zod'
import { adminSession } from '../../../shell/session'

export const api = <T extends z.ZodType>(path: string, schema: T, options?: Parameters<typeof adminSession.moduleRequest>[3]) =>
  adminSession.moduleRequest('b2b', path, schema, options)

const idSchema = z.object({ id: z.uuid() })
/** Adds a new row, or changes the one with this id. */
export const save = (path: string, body: unknown, id?: string) => api(id ? `${path}/${id}` : path, idSchema, { method: id ? 'PUT' : 'POST', body })
/** Sends something that is answered with nothing. */
export const tell = (path: string, body: unknown, method: 'POST' | 'PUT' = 'POST') => api(path, z.null(), { method, body })

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export const when = (time: string) =>
  new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
export const has = (query: string, ...texts: string[]) => texts.join(' ').toLowerCase().includes(query.trim().toLowerCase())
