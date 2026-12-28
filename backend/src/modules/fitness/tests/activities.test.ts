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
      expect((await listActivities()).map(({ name }) => name)).toEqual([
        'Gyms', 'Trainers', 'Yoga', 'Courts', 'Swimming', 'Zumba', 'CrossFit', 'Pilates', 'Aerobics', 'Cricket', 'Football', 'Badminton', 'Meditation', 'Dance fitness', 'Martial arts',
      ])
    }
  })
  it('keep the order and hide those that are switched off', async () => {
    saved()
    const list = (await listActivities()).reverse().map((one) => ({ ...one, isActive: one.id !== 'yoga' }))
    saved(JSON.stringify(list))
    const shown = (await shownActivities()).map(({ id }) => id)
    expect([shown[0], shown.at(-1), shown.includes('yoga'), shown.length]).toEqual(['martial_arts', 'gym', false, 14])
    expect(await listActivities()).toHaveLength(15)
  })
  it('that are new since the last save stand at the end', async () => {
    saved()
    const old = (await listActivities()).filter(({ id }) => id === 'yoga' || id === 'gym').map((one) => ({ ...one, image: 'https://example.com/a.webp' }))
    saved(JSON.stringify([...old, { id: 'gone', name: 'Gone' }]))
    const list = await listActivities()
    expect(list.slice(0, 2)).toEqual(old)
    expect(list).toHaveLength(15)
  })
  it('still show when the settings cannot be read', async () => {
    vi.mocked(getAppSettings).mockRejectedValue(new ApiError(500, 'No key.', 'WRONG_ENCRYPTION_KEY'))
    expect(await shownActivities()).toHaveLength(15)
  })
  it('must be sent all together, each once', async () => {
    saved()
    const list = await listActivities()
    expect(activitiesSchema.safeParse(list).success).toBe(true)
    expect(activitiesSchema.safeParse(list.slice(1)).success).toBe(false)
    expect(activitiesSchema.safeParse([...list.slice(1), list[1]]).success).toBe(false)
  })
})
