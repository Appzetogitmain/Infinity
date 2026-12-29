import { randomInt } from 'node:crypto'
import type { Request, RequestHandler, Response } from 'express'
import { logger } from '@/config/logger'
import { db } from '@/config/database'
import { pushNotice } from '@/core/notifications/push'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

export const module = 'warehousing'
export type Tx = Prisma.TransactionClient

/** Sends what the function returns. */
export const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

/* A day is written like "2026-12-29" and is always a day in India, which is 5:30 ahead of UTC all year. */
export const today = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10)
/** A "date" column holds the day at midnight UTC. */
export const dateOf = (day: string) => new Date(`${day}T00:00:00Z`)
export const dayOf = (date: Date) => date.toISOString().slice(0, 10)
/** When a day in India begins. */
export const startOf = (day: string) => new Date(dateOf(day).getTime() - 330 * 60_000)
export const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000)

/** A number for a label, such as "P-4820193375". Unique in the table, and hard to guess. */
export const newCode = (letter: string) => `${letter}-${String(randomInt(1e10)).padStart(10, '0')}`
/** A short number people can say, made from the id. */
export const shortCode = (letter: string, id: string) => `${letter}-${id.replaceAll('-', '').slice(-8).toUpperCase()}`

export const history = (events: { toStatus: string; createdAt: Date; reason: string | null }[]) =>
  [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(({ toStatus, createdAt, reason }) => ({ status: toStatus, at: createdAt.toISOString(), reason: reason ?? '' }))

/** Someone else made the same change a moment before. */
export function alreadyMoved(error: unknown) {
  if (!(error instanceof ApiError && ['ORDER_CHANGED', 'INVALID_TRANSITION'].includes(error.code))) throw error
}

/** Work that nobody waits for. What fails is done again by the sweep or by hand. */
export const later = (what: string, work: () => Promise<unknown>) =>
  void work().catch((error: unknown) => logger.warn({ error: (error as Error).message }, `Warehousing: ${what} was not done`))

export const tellSeller = (sellerId: string, key: string, title: string, body: string) =>
  later('a message to a seller', async () => {
    const seller = await db.warehouseSeller.findUnique({ where: { id: sellerId } })
    if (seller) await pushNotice([seller.accountId], { key: `warehousing:${key}`, title, body })
  })

/** The owner and the managers. */
export const tellWarehouse = (warehouseId: string, key: string, title: string, body: string) =>
  later('a message to a warehouse', async () => {
    const [warehouse, staff] = await Promise.all([
      db.warehouse.findUnique({ where: { id: warehouseId } }), db.warehouseStaff.findMany({ where: { warehouseId, status: 'active', role: 'manager' } }),
    ])
    const accounts = staff.length ? await db.account.findMany({ where: { role: 'partner', phone: { in: staff.map(({ phone }) => phone) } } }) : []
    await pushNotice([...(warehouse?.ownerId ? [warehouse.ownerId] : []), ...accounts.map(({ id }) => id)], { key: `warehousing:${key}`, title, body })
  })
