import { ApiRequestError } from '@shared/contracts/http'
import { partnerSignupSchema } from '@shared/contracts/partners'
import type { PartnerService } from '@shared/contracts/partners'
import { z } from 'zod'
import { api } from '../api'

/** Whether the partner already has a business here. A module that is switched off counts as none. */
const owns = (path: string) =>
  api(path, z.array(z.object({ id: z.string() }))).then(
    (list) => list.length > 0,
    (error: unknown) => {
      if (error instanceof ApiRequestError && error.status === 404) return false
      throw error
    }
  )

/** Where each built module lists the partner's own businesses. */
const businesses: readonly (readonly [PartnerService, string])[] = [
  ['restaurant', '/food/partner/restaurants'],
  ['seller', '/grocery/partner/stores'],
  ['fitness', '/fitness/partner/venues'],
  // Someone invited to work at a gym accepts inside Fitness and needs no papers of their own.
  ['fitness', '/fitness/partner/invites'],
  ['pet-care', '/pet-care/partner/providers'],
  ['beauty', '/beauty/partner/salons'],
  ['healthcare', '/healthcare/partner/places'],
  ['laundry', '/laundry/partner/shops'],
  ['laundry', '/laundry/partner/invites'],
  ['warehousing', '/warehousing/partner/warehouses'],
  // Invited to work there, as in Fitness.
  ['warehousing', '/warehousing/partner/invites'],
]

/** Everything that decides what the partner sees: their sign-up and the businesses that already run. */
export async function loadPartner() {
  const [signup, ...has] = await Promise.all([
    api('/partner/signup', partnerSignupSchema),
    ...businesses.map(([, path]) => owns(path)),
  ])
  const running: PartnerService[] = businesses.filter((_, index) => has[index]).map(([service]) => service)
  return { running, signup }
}
export type Partner = Awaited<ReturnType<typeof loadPartner>>
