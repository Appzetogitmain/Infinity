import { activitiesSchema, activityIds, categoryNames, type Activity } from '@contracts/fitness'
import { recordAudit } from '@/core/audit/audit'
import { getAppSettings, saveAppSettings } from '@/core/settings/app-settings'
import { ApiError } from '@/utils/ApiError'

/** The activities with their pictures. One row of app_settings, as the sound of the website is. */
export const ACTIVITIES = 'FITNESS_ACTIVITIES'

const usual: Activity[] = activityIds.map((id) => ({ id, name: id === 'gym' ? 'Gyms' : categoryNames[id], image: '', banner: '', photo: '', isActive: true }))

/** Undefined when nobody saved them yet, or when what was saved no longer fits. */
export async function savedActivities() {
  const { keys } = await getAppSettings()
  try {
    return activitiesSchema.safeParse(JSON.parse(keys[ACTIVITIES]?.value ?? 'null')).data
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
