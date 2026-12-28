import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { accountOf } from '@/core/auth/accounts'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'

/** Sends what the function returns. */
export const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

/** Sent again after a bad network, the same key makes one order. */
export const keyOf = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']

/** The routes of one feature. Under a business it still sees the id of the business. */
export const featureRouter = () => Router({ mergeParams: true })
/** The customer or partner who asks. */
export const me = (res: Response) => accountOf(res).id
/** The admin who asks. */
export const staff = (res: Response) => staffOf(res).id
/** The business in the address. The routes of a partner are only reached for their own. */
export const provider = (req: Request) => param(req, 'providerId')

/** An id from the address. */
export const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
