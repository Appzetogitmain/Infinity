import { z } from 'zod'
import { adminSession } from '../../../shell/session'

export const api = <T extends z.ZodType>(path: string, schema: T, options?: Parameters<typeof adminSession.moduleRequest>[3]) =>
  adminSession.moduleRequest('home-services', path, schema, options)

export const idSchema = z.object({ id: z.uuid() })

/** Adds a new row, or changes the one with this id. */
export const save = (path: string, body: unknown, id?: string) =>
  api(id ? `${path}/${id}` : path, idSchema, { method: id ? 'PUT' : 'POST', body })

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export const when = (time: string) =>
  new Date(time).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
