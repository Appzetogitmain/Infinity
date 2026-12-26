import { z } from 'zod'
import { activityIds, activitySchema, categoryNames, type Activity, type ActivityId } from '@contracts/fitness'
import { recordAudit } from '@/core/audit/audit'
import { getAppSettings, saveAppSettings } from '@/core/settings/app-settings'
import { ApiError } from '@/utils/ApiError'

/** The activities with their pictures. One row of app_settings, as the sound of the website is. */
export const ACTIVITIES = 'FITNESS_ACTIVITIES'

const names: Record<ActivityId, string> = { ...categoryNames, gym: 'Gyms', trainer: 'Trainers', court: 'Courts' }
export const usual: Activity[] = activityIds.map((id) => ({ id, name: names[id], image: '', banner: '', photo: '', isActive: true }))
const storedSchema = z.array(z.unknown()).transform((list) => list.flatMap((one) => activitySchema.safeParse(one).data ?? []))

/** Undefined when nobody saved them yet. Activities that came after the last save stand at the end. */
export async function savedActivities() {
  const { keys } = await getAppSettings()
  try {
    const saved = storedSchema.safeParse(JSON.parse(keys[ACTIVITIES]?.value ?? 'null')).data
    return saved?.length ? [...saved, ...usual.filter(({ id }) => !saved.some((one) => one.id === id))] : undefined
  } catch {
    return undefined
  }
}
export const listActivities = async () => (await savedActivities()) ?? usual

/** For customers. When the settings cannot be read they still see the names. */
export async function shownActivities() {
  const all = await listActivities().catch((error: unknown) => {
    if (error instanceof ApiError) return usual
    throw error
  })
  return all.filter(({ isActive }) => isActive)
}

export async function saveActivities(list: Activity[], staffId: string) {
  await saveAppSettings({ [ACTIVITIES]: JSON.stringify(list) }, staffId)
  await recordAudit(staffId, 'fitness.activities.update', 'app_settings', undefined, list)
  return list
}
