import { vi } from 'vitest'

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
// The stand-in for the database knows only the tables of Laundry, so only its journeys make a captain busy here.
vi.mock('@/core/dispatch/busy', async () => {
  const { db } = await import('@/config/database')
  const jobs = (driverId: string, reader: Pick<typeof db, 'laundryTask'> = db, not?: string) =>
    reader.laundryTask.count({ where: { driverId, status: { in: ['assigned', 'arrived', 'carrying'] }, ...(not ? { id: { not } } : {}) } })
  const isBusy = async (driverId: string) => (await jobs(driverId)) > 0
  return {
    busyDrivers: async (ids: string[]) => {
      const busy = await Promise.all(ids.map(isBusy))
      return new Set(ids.filter((_, i) => busy[i]))
    },
    claimDriver: async (tx: Pick<typeof db, 'laundryTask'>, driverId: string, jobId: string) => (await jobs(driverId, tx, jobId)) === 0,
    isBusy,
  }
})
vi.mock('@/config/redis', () => ({ redis: { disconnect: () => undefined, on: () => undefined }, createWorkerConnection: () => undefined }))
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

/** The whole API of Laundry with a stand-in for the database. It needs no server, so it runs on every PC. */
await import('./scenarios')
