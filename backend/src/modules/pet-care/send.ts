import type { Request, RequestHandler, Response } from 'express'
import { z } from 'zod'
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

/** An id from the address. */
export const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
