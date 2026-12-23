import type { Request, Response } from 'express'
import { z } from 'zod'
import { changeTemplateStatusSchema, createTemplateOrderSchema } from '@contracts/_template'
import { toOrderDto } from '@/core/orders/orders.service'
import { parse } from '@/utils/parse'
import * as service from './template.service'

/** Controllers only read the request and write the response. Logic goes in the service. */
const idSchema = z.object({ id: z.uuid() })
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })

export async function create(req: Request, res: Response) {
  const input = parse(createTemplateOrderSchema, req.body)
  const headers = parse(keySchema, req.headers)
  const order = await service.create({ ...input, idempotencyKey: headers['idempotency-key'] })
  res.status(201).json({ success: true, data: toOrderDto(order) })
}

export async function get(req: Request, res: Response) {
  const { id } = parse(idSchema, req.params)
  res.json({ success: true, data: toOrderDto(await service.get(id)) })
}

export async function changeStatus(req: Request, res: Response) {
  const { id } = parse(idSchema, req.params)
  const input = parse(changeTemplateStatusSchema, req.body)
  res.json({ success: true, data: toOrderDto(await service.changeStatus({ id, ...input })) })
}
