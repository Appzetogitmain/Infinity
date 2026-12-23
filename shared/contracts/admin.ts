import { z } from 'zod'

/** Contracts for the admin and developer panels. */
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email.')),
  password: z.string().min(1, 'Enter your password.').max(200),
})
export type LoginInput = z.infer<typeof loginSchema>

export const staffSchema = z.object({ id: z.uuid(), name: z.string(), email: z.string() })
export type Staff = z.infer<typeof staffSchema>

export const sessionSchema = z.object({ token: z.string(), user: staffSchema })

export const moduleFlagSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
})
export const moduleFlagsSchema = z.array(moduleFlagSchema)
export type ModuleFlag = z.infer<typeof moduleFlagSchema>

export const updateModuleFlagsSchema = z.record(z.string(), z.boolean())

export const adminOverviewSchema = z.object({
  orders: z.number().int(),
  categories: z.number().int(),
  staff: z.number().int(),
  modules: moduleFlagsSchema,
})

export const categorySchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  module: z.string(),
  parentId: z.uuid().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
})
export const categoriesSchema = z.array(categorySchema)
export type Category = z.infer<typeof categorySchema>

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters.').max(80),
  slug: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use small letters, numbers and hyphens.'),
  parentId: z.uuid().optional(),
})

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    isActive: z.boolean(),
    sortOrder: z.number().int().min(0).max(10_000),
  })
  .partial()

export const developerOverviewSchema = z.object({
  version: z.string(),
  environment: z.string(),
  node: z.string(),
  uptimeSeconds: z.number(),
  memoryMb: z.number(),
  services: z.object({ database: z.enum(['up', 'down']), redis: z.enum(['up', 'down']) }),
  modules: moduleFlagsSchema,
})

export const developerAccountsSchema = z.array(
  staffSchema.extend({ isActive: z.boolean(), lastLoginAt: z.iso.datetime().nullable() })
)
