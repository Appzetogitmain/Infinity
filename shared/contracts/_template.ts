import { z } from 'zod'
import { paiseSchema } from './orders'

export const templateStates = ['placed', 'accepted', 'completed', 'cancelled'] as const

export const createTemplateOrderSchema = z.object({
  customerId: z.uuid(), // Milestone 1: take this from the logged-in user instead
  totalPaise: paiseSchema,
})

export const changeTemplateStatusSchema = z.object({
  to: z.enum(templateStates),
  reason: z.string().trim().max(500).optional(),
})
