import { z } from 'zod'
import { beautyDeliverySchema } from '@shared/contracts/beauty/delivery'
import { foodOrderSchema } from '@shared/contracts/food'
import { groceryOrderSchema } from '@shared/contracts/grocery'
import { laundryTaskSchema } from '@shared/contracts/laundry/driver'
import type { MoveTask, FailTask } from '@shared/contracts/laundry/driver'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../api'
import { businesses, fromBeauty, fromFood, fromGrocery, fromLaundry, unavailable } from './model'
import type { Business, Delivery, RiderStatus } from './model'

/** The rider API of all businesses has the same shape. Only the address and the order differ, and the steps of Laundry. */
const sides = {
  beauty: { one: beautyDeliverySchema.transform(fromBeauty), root: '/beauty/driver' },
  food: { one: foodOrderSchema.transform(fromFood), root: '/food/driver' },
  grocery: { one: groceryOrderSchema.transform(fromGrocery), root: '/grocery/driver' },
  laundry: { one: laundryTaskSchema.transform(fromLaundry), root: '/laundry/driver' },
} satisfies Record<Business, { one: z.ZodType<Delivery>; root: string }>

const one = (business: Business): z.ZodType<Delivery> => sides[business].one
const list = (business: Business) => z.array(one(business))
const root = (business: Business) => sides[business].root
type Ref = Pick<Delivery, 'business' | 'id'>

/** A module that is switched off answers 404 or 403. That is not a problem of the driver. */
export const isOff = (error: unknown) =>
  error instanceof ApiRequestError && (error.status === 404 || error.status === 403)
export const isGone = (error: unknown) => error instanceof ApiRequestError && error.status === 404

/** Orders near the driver that nobody has taken. */
export const loadOffers = (business: Business) =>
  api(`${root(business)}/offers`, list(business)).catch((error: unknown) => {
    // Without a position there are no offers yet. Going online already says what is wrong.
    if (isOff(error) || (error instanceof ApiRequestError && error.code === 'LOCATION_NEEDED'))
      return []
    throw error
  })

/** Orders of this driver: the ones not finished yet, or the latest ones. */
export const loadOrders = (business: Business, query: 'group=live' | 'status=delivered' | '') =>
  api(`${root(business)}/orders?limit=100${query && `&${query}`}`, list(business)).catch(
    (error: unknown) => {
      if (isOff(error)) return []
      throw error
    }
  )

/**
 * Asks every business at once. One that fails never hides the others: `failed` and `problem` name it.
 * Throws only when none of them answers.
 */
export async function fromEach(load: (business: Business) => Promise<Delivery[]>) {
  const answers = await Promise.allSettled(businesses.map(load))
  if (answers.every((answer) => answer.status === 'rejected'))
    throw (answers[0] as PromiseRejectedResult).reason
  const failed = businesses.filter((_, i) => answers[i]?.status === 'rejected')
  const rows = answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []))
  return { failed, problem: unavailable(failed), rows }
}

export const loadOrder = ({ business, id }: Ref) =>
  api(`${root(business)}/orders/${id}`, one(business))
export const acceptOrder = ({ business, id }: Ref) =>
  api(`${root(business)}/orders/${id}/accept`, one(business), { body: {}, method: 'POST' })
export const moveOrder = ({ business, id }: Ref, to: RiderStatus, otp?: string) =>
  api(`${root(business)}/orders/${id}/status`, one(business), { body: { otp, to }, method: 'POST' })
/** Gives it back before pickup. */
export const releaseOrder = ({ business, id }: Ref, reason: string) =>
  api(`${root(business)}/orders/${id}/release`, z.unknown(), { body: { reason }, method: 'POST' })

/** A step of a laundry journey: at the door, the bags with their labels and the code, or the handover. */
export const moveLaundry = ({ id }: Pick<Delivery, 'id'>, body: MoveTask) =>
  api(`${root('laundry')}/orders/${id}/move`, one('laundry'), { body, method: 'POST' })
/** It did not work out. With the bags the journey goes on, back to the shop; without them it ends here. */
export const failLaundry = ({ id }: Pick<Delivery, 'id'>, reason: FailTask['reason'], note: string) =>
  api(`${root('laundry')}/orders/${id}/fail`, one('laundry').nullable(), { body: { note, reason }, method: 'POST' })
