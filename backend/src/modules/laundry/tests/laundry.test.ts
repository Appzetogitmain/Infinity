import { vi } from 'vitest'

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/config/redis', () => ({ redis: { disconnect: () => undefined, on: () => undefined }, createWorkerConnection: () => undefined }))
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

/** The whole API of Laundry with a stand-in for the database. It needs no server, so it runs on every PC. */
await import('./scenarios')
