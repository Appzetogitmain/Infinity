import { z } from 'zod'

/** What every later feature of Pet Care (M08) tells the first pages of the two apps and the admin panel, in one form. */

export const featureIds = ['packs', 'sitting', 'training', 'shop', 'transport', 'photography', 'adoption', 'insurance', 'livestock'] as const
export type FeatureId = (typeof featureIds)[number]

const item = {
  feature: z.enum(featureIds),
  /** What the pages of the feature open. */
  id: z.uuid(),
  /** "Sitting for Bruno" */
  title: z.string(),
  /** Who and when: "Asha Verma · 24 Dec 2026" */
  line: z.string(),
  /** The status in words. */
  label: z.string(),
  at: z.iso.datetime(),
}

/** One thing a customer booked, bought or asked for. */
export const goingSchema = z.object({
  ...item,
  tone: z.enum(['live', 'done', 'off']),
  /** It is still going on, or something is still to pay. */
  isCurrent: z.boolean(),
  /** What the customer has to do now, such as "₹500 to pay". Empty: nothing. */
  ask: z.string(),
})
export type Going = z.infer<typeof goingSchema>

/** One piece of work of a partner. */
export const partnerItemSchema = z.object({
  ...item,
  tone: z.enum(['neutral', 'success', 'warning', 'danger', 'info']),
  /** The phone rings until it is answered. */
  needsAnswer: z.boolean(),
  /** It belongs on the page of today. */
  isToday: z.boolean(),
})
export type PartnerItem = z.infer<typeof partnerItemSchema>

/** A figure on the first page of the admin panel. `page` is the slug it opens. */
export const alertSchema = z.object({
  feature: z.enum(featureIds), title: z.string(), helper: z.string(), value: z.number().int(), page: z.string(), isUrgent: z.boolean(),
})
export type Alert = z.infer<typeof alertSchema>

/** One field of a setting on the page "Prices & Rules". "rupees" and "percent" are kept as paise and bps. */
export type SettingField<Key extends string = string> = { key: Key; label: string; kind: 'rupees' | 'percent' | 'count'; note?: string; min?: number; max?: number }
