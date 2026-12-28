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

/** Everything that decides what the partner sees: their sign-up and the businesses that already run. */
export async function loadPartner() {
  const [signup, restaurant, store] = await Promise.all([
    api('/partner/signup', partnerSignupSchema),
    owns('/food/partner/restaurants'),
    owns('/grocery/partner/stores'),
  ])
  const running: PartnerService[] = [...(restaurant ? (['restaurant'] as const) : []), ...(store ? (['seller'] as const) : [])]
  return { running, signup }
}
export type Partner = Awaited<ReturnType<typeof loadPartner>>
