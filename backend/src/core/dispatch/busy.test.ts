import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../config/database'
import { busyDrivers, claimDriver, isBusy } from './busy'

vi.mock('../../config/database', () => ({ db: { $queryRaw: vi.fn(), $executeRaw: vi.fn() } }))
const jobs = (...rows: [driverId: string, jobId: string][]) =>
  vi.mocked(db.$queryRaw).mockResolvedValue(rows.map(([driverId, jobId]) => ({ driverId, jobId })) as never)

beforeEach(() => vi.clearAllMocks())

describe('one job at a time', () => {
  it('names the captains who have a job, and asks nothing for nobody', async () => {
    jobs(['a', 'ride'], ['a', 'food'], ['b', 'laundry'])
    expect(await busyDrivers(['a', 'b', 'c'])).toEqual(new Set(['a', 'b']))
    expect(await isBusy('c')).toBe(false)
    vi.clearAllMocks()
    expect(await busyDrivers([])).toEqual(new Set())
    expect(db.$queryRaw).not.toHaveBeenCalled()
  })

  it('gives a job to a free captain, and again to the one who has this very job', async () => {
    jobs()
    expect(await claimDriver(db, 'a', 'ride')).toBe(true)
    jobs(['a', 'ride'])
    expect(await claimDriver(db, 'a', 'ride')).toBe(true)
    expect(await claimDriver(db, 'a', 'food')).toBe(false)
  })

  it('locks the captain before it looks, so two jobs cannot be given at once', async () => {
    jobs()
    await claimDriver(db, 'a', 'ride')
    expect(vi.mocked(db.$executeRaw).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(db.$queryRaw).mock.invocationCallOrder[0]!)
  })
})
