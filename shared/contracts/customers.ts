import { z } from 'zod'
import { paiseSchema } from './orders'

/**
 * Contracts for the platform's customers in the admin panel. One customer account is used by every module,
 * so these are the only ones that show the orders of all modules together and block an account.
 */

export const customerStatuses = ['active', 'blocked'] as const

export const customerSorts = ['newest', 'name_asc', 'name_desc', 'orders_asc', 'orders_desc'] as const

export const listCustomersSchema = z.object({
  status: z.enum(customerStatuses).optional(),
  search: z.string().trim().max(80).default(''),
  /** Days in India: joined on that day, or placed an order on it. */
  joinedOn: z.iso.date().optional(),
  orderedOn: z.iso.date().optional(),
  sort: z.enum(customerSorts).default('newest'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(50),
})

export const customerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  /** In all modules. */
  orders: z.number().int(),
  /** Of the orders that were delivered or completed, in all modules. */
  spentPaise: paiseSchema,
})
export type Customer = z.infer<typeof customerSchema>

export const customersSchema = z.object({ rows: z.array(customerSchema), total: z.number().int() })

export const customerDetailSchema = customerSchema.extend({
  modules: z.array(z.object({ module: z.string(), orders: z.number().int() })),
  recentOrders: z.array(
    z.object({ id: z.uuid(), module: z.string(), status: z.string(), totalPaise: paiseSchema, createdAt: z.iso.datetime() })
  ),
})
export type CustomerDetail = z.infer<typeof customerDetailSchema>

export const customerActiveSchema = z.object({ isActive: z.boolean() })
