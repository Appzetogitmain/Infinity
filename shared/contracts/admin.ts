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

/** `enabled`: the developer's switch of the module's server. `shown`: the admin's, whether customers see it. */
export const moduleVisibilitySchema = moduleFlagSchema.extend({ shown: z.boolean() })
export const moduleVisibilitiesSchema = z.array(moduleVisibilitySchema)
export type ModuleVisibility = z.infer<typeof moduleVisibilitySchema>
/** The ids of the modules the apps show. */
export const shownModulesSchema = z.object({ modules: z.array(z.string()) })

export const adminOverviewSchema = z.object({
  orders: z.number().int(),
  categories: z.number().int(),
  staff: z.number().int(),
  modules: moduleFlagsSchema,
})

/** The orders of every module, for Global > Reports. The days are days in India; without them, all time. */
export const overallReportFilterSchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() })

export const overallReportSchema = z.object({
  modules: z.array(
    z.object({
      module: z.string(),
      orders: z.number().int(),
      /** Delivered or completed. */
      completed: z.number().int(),
      cancelled: z.number().int(),
      /** Of the completed orders, in paise. */
      salesPaise: z.number().int(),
    })
  ),
})
export type OverallReport = z.infer<typeof overallReportSchema>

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

/** Settings the server needs before it can read the database. They stay in backend/.env. */
const startupKeys = /^(DATABASE_URL|ENCRYPTION_KEY|DB_TUNNEL.*|REDIS_URL|PORT|NODE_ENV)$/

export const envSettingsSchema = z.object({
  canSave: z.boolean(),
  keys: z.record(z.string(), z.object({ value: z.string() })),
})

/** Key to new value. An empty value removes the key. */
export const updateEnvSettingsSchema = z.record(
  z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{1,63}$/, 'Use capital letters, numbers and _ in key names.')
    .refine((name) => !startupKeys.test(name), 'This setting stays in backend/.env.'),
  z.string().max(20000)
)

export const serverSettingsSchema = z.record(
  z.string(),
  z.object({
    value: z.string(),
    masked: z.string(),
    isSet: z.boolean(),
    isSecret: z.boolean(),
    readOnly: z.boolean(),
  })
)
