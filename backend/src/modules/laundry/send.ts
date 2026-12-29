import path from 'node:path'
import type { Request, RequestHandler, Response } from 'express'
import { z } from 'zod'
import { saveFile } from '@/core/media/files'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'

/** Sends what the function returns. */
export const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }
export const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
export const idOf = (req: Request) => param(req, 'id')
/** Every request that makes an order carries one, so a second tap makes no second order. */
export const keyOf = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
/** One photo. The answer is the path to save with the order, the item or the shop. */
export const savePhoto = (folder: string) =>
  send(async (req) => {
    if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
    return { path: await saveFile(`laundry/${folder}`, req.file.buffer, path.extname(req.file.originalname)) }
  }, 201)
