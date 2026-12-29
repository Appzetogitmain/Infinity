import { afterAll, vi } from 'vitest'
import { redis } from '@/config/redis'

// These tests ask more often than one address may in a minute.
vi.mock('@/middleware/rateLimiter', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return { apiLimiter: pass, loginLimiter: pass }
})

/** Needs PostgreSQL, so only GitHub runs it. What two people do at the same moment is tested only here. */
await import('./scenarios')
afterAll(() => redis.disconnect())
