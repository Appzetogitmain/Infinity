import { Router, type Request } from 'express'
import { z } from 'zod'
import { bulkProductsSchema } from '@contracts/grocery/partner-extra'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import { addMany } from './partner-extra.service'
import { ownStore } from './partner.service'

const shop = (req: Request) => parse(z.object({ storeId: z.uuid() }), req.params).storeId

/**
 * More for the seller in the Vendor app. Mounted under /grocery/partner, beside `partnerRoutes`.
 * The login is asked for on the route itself, so requests for the other router do not pay for it twice.
 */
export const partnerExtraRoutes = Router().post('/stores/:storeId/products/bulk', requireAccount('partner'), async (req, res) => {
  const storeId = shop(req)
  // Someone else's store is "not found".
  await ownStore(accountOf(res).id, storeId)
  const data = await addMany(storeId, parse(bulkProductsSchema, req.body))
  res.json({ success: true, data })
})
