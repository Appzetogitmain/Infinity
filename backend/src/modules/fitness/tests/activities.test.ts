import { beforeEach, describe, expect, it, vi } from 'vitest'
import { activitiesSchema } from '@contracts/fitness'
import { getAppSettings } from '@/core/settings/app-settings'
import { ApiError } from '@/utils/ApiError'
import { listActivities, shownActivities } from '../activities.service'

vi.mock('@/core/audit/audit', () => ({ recordAudit: vi.fn() }))
vi.mock('@/core/settings/app-settings', () => ({ getAppSettings: vi.fn(), saveAppSettings: vi.fn() }))
const saved = (value?: string) => vi.mocked(getAppSettings).mockResolvedValue({ canSave: true, keys: value ? { FITNESS_ACTIVITIES: { value } } : {} })

beforeEach(() => void vi.clearAllMocks())

describe('the activities', () => {
  it('have their usual names until an admin saves them, and when what was saved is broken', async () => {
    for (const value of [undefined, 'not json', '[]']) {
      saved(value)
      expect((await listActivities()).map(({ name }) => name)).toEqual(['Gyms', 'Yoga', 'Zumba', 'Aerobics', 'CrossFit', 'Pilates'])
    }
  })
  it('keep the order and hide those that are switched off', async () => {
    saved()
    const list = (await listActivities()).reverse().map((one) => ({ ...one, isActive: one.id !== 'yoga' }))
    saved(JSON.stringify(list))
    expect((await shownActivities()).map(({ id }) => id)).toEqual(['pilates', 'crossfit', 'aerobics', 'zumba', 'gym'])
    expect(await listActivities()).toHaveLength(6)
  })
  it('still show when the settings cannot be read', async () => {
    vi.mocked(getAppSettings).mockRejectedValue(new ApiError(500, 'No key.', 'WRONG_ENCRYPTION_KEY'))
    expect(await shownActivities()).toHaveLength(6)
  })
  it('must be sent all together, each once', async () => {
    saved()
    const list = await listActivities()
    expect(activitiesSchema.safeParse(list).success).toBe(true)
    expect(activitiesSchema.safeParse(list.slice(1)).success).toBe(false)
    expect(activitiesSchema.safeParse([...list.slice(1), list[1]]).success).toBe(false)
  })
})
