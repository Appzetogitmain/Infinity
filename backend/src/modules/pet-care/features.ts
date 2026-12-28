import type { Router } from 'express'
import type { Alert, FeatureId, Going, PartnerItem } from '@contracts/pet-care/features'
import type { Prisma } from '@/generated/prisma/client'
import type { Sold } from './money'

/**
 * How the later features of Pet Care join the first ones. Each has its own files and describes itself here, so that the routes, payments,
 * earnings, reviews, reports, time limits and first pages know it. `register.ts` fills the list. Nothing is imported here, so no circle comes up.
 */

type Tx = Prisma.TransactionClient
/** Whose order it is, for a review or a report. */
export type About = {
  /** Who was with the pet, when that is not always the partner of the order. */
  metProviderId?: string | null
  providerId: string | null
  customerId: string
  customerName: string
  status: string
}

export type PetFeature = {
  id: FeatureId
  /** Behind the sign-in of a customer, under /pet-care. */
  customer?: Router
  /** Under /pet-care/partner/providers/:providerId, after the check that the business is theirs. */
  partner?: Router
  /** Under /pet-care/admin, after the sign-in of our team. */
  admin?: Router
  /** Only a feature with orders of its own. */
  order?: {
    /** What the incident desk calls it. */
    subject: string
    is: (tx: Tx, id: string) => Promise<boolean>
    /** What can be paid online now. Throws when there is nothing. */
    due: (tx: Tx, id: string) => Promise<number>
    /** False when the bill changed meanwhile: the money then goes to the balance of the customer. */
    paid: (tx: Tx, id: string, paise: number) => Promise<boolean>
    about: (id: string) => Promise<About | null>
    /** The statuses in which the customer can rate it. */
    canRate: readonly string[]
    /** All that ended for good, as the earnings count it. */
    earned: (client: Tx, providerId?: string) => Promise<(Sold & { providerId: string | null })[]>
  }
  /** Times the partner is taken, so a clinic visit and a photo session are never at the same time. */
  busy?: (client: Tx, providerId: string, from: Date, to: Date) => Promise<{ startsAt: Date; endsAt: Date }[]>
  /** What the customer has here, the newest first, at most 100. */
  going?: (customerId: string) => Promise<Going[]>
  /** What the partner has to answer or do. Only what is open, or was finished today. */
  work?: (providerId: string) => Promise<PartnerItem[]>
  alerts?: () => Promise<Alert[]>
  /** Runs each minute in the worker. */
  keepLimits?: () => Promise<unknown>
}

export const features: PetFeature[] = []

/** The feature that has this order. */
export async function featureOf(tx: Tx, orderId: string) {
  for (const { order } of features) if (order && (await order.is(tx, orderId))) return order
  return undefined
}
export async function aboutOrder(orderId: string) {
  for (const { order } of features) {
    const about = await order?.about(orderId)
    if (order && about) return { ...about, subject: order.subject, canRate: order.canRate }
  }
  return undefined
}
/** One list of what every feature says. */
export const fromAll = async <T>(ask: (feature: PetFeature) => Promise<T[]> | undefined) => (await Promise.all(features.map((feature) => ask(feature) ?? []))).flat()
