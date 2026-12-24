import {
  cashbackOfferSchema, referralSettingsSchema, type CashbackInput, type CashbackOfferDto, type ReferralSettings,
} from '@contracts/food/marketing'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodCashbackOffer } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { readSetting, writeSetting } from './saved-settings'

/**
 * Cashback offers and referral rewards, as the admin sets them. Nothing here moves money:
 * both are paid into a customer wallet, which does not exist yet.
 */

/* ---------- Cashback ---------- */

const toDto = (row: FoodCashbackOffer): CashbackOfferDto =>
  cashbackOfferSchema.parse({
    ...row,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
  })

export const cashbackOffers = async () =>
  (await db.foodCashbackOffer.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })).map(toDto)

export async function saveCashback(id: string | null, staffId: string, input: CashbackInput) {
  if (id && !(await db.foodCashbackOffer.count({ where: { id } }))) throw ApiError.notFound('Cashback offer')
  // The amount of the type that was not chosen is never kept.
  const isPercent = input.cashbackType === 'percent'
  const data = {
    ...input,
    percentBps: isPercent ? input.percentBps : 0,
    maxCashbackPaise: isPercent ? input.maxCashbackPaise : 0,
    flatPaise: isPercent ? 0 : input.flatPaise,
  }
  const offer = id
    ? await db.foodCashbackOffer.update({ where: { id }, data })
    : await db.foodCashbackOffer.create({ data })
  await recordAudit(staffId, id ? 'food.cashback.update' : 'food.cashback.create', 'food_cashback_offer', offer.id, data)
  return toDto(offer)
}

export async function removeCashback(id: string, staffId: string) {
  const { count } = await db.foodCashbackOffer.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Cashback offer')
  await recordAudit(staffId, 'food.cashback.delete', 'food_cashback_offer', id)
}

/* ---------- Refer and earn ---------- */

const REFERRAL = 'referral'

export const referralSettings = async (): Promise<ReferralSettings> =>
  referralSettingsSchema.parse(await readSetting(REFERRAL))

export async function saveReferral(value: ReferralSettings, staffId: string) {
  await writeSetting(REFERRAL, value, staffId, 'food.referral.update')
  return value
}
