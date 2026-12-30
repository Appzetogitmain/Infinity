import {
  healthcareBannersSchema, healthcareHomeSchema, healthcareSettingsSchema,
  type HealthcareBanner, type HealthcareHome, type HealthcareHomePage, type HealthcareSettings,
} from '@contracts/healthcare'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'

/** The rules, the first page of the app and its banners have keys of their own, so changing one never touches another. */
type Key = 'default' | 'home' | 'banners'
const read = async (key: Key) => (await db.healthSetting.findUnique({ where: { key } }))?.value

async function save<T extends Prisma.InputJsonValue>(key: Key, action: string, value: T, staffId: string) {
  await db.healthSetting.upsert({ where: { key }, create: { key, value, updatedBy: staffId }, update: { value, updatedBy: staffId } })
  await recordAudit(staffId, action, 'health_settings', key, value)
  return value
}

/** A setting that was never saved has its default from the contract. */
export const getSettings = async (): Promise<HealthcareSettings> => healthcareSettingsSchema.parse((await read('default')) ?? {})
export const saveSettings = (value: HealthcareSettings, staffId: string) => save('default', 'healthcare.settings.update', value, staffId)

export const getHome = async (): Promise<HealthcareHome> => healthcareHomeSchema.parse((await read('home')) ?? {})
export const saveHome = (value: HealthcareHome, staffId: string) => save('home', 'healthcare.home.update', value, staffId)

export const getBanners = async (): Promise<HealthcareBanner[]> => healthcareBannersSchema.parse((await read('banners')) ?? [])
export const saveBanners = (value: HealthcareBanner[], staffId: string) => save('banners', 'healthcare.banners.update', value, staffId)

/** What the Customer app shows first. */
export async function homePage(): Promise<HealthcareHomePage> {
  const [home, banners] = await Promise.all([getHome(), getBanners()])
  return { home, banners: banners.filter(({ isActive }) => isActive) }
}
