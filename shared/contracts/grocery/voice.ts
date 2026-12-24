import { z } from 'zod'
import { accountRoles, locationSchema } from '../accounts'
import { dayRangeSchema } from './reports'

/** Contracts for what people tell Grocery: a mail address for news, feedback about the app, and safety reports. */
const count = z.number().int()
const search = z.string().trim().max(60).default('')

/* ---------- Subscribed users ---------- */

export const subscribeSchema = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email.')) })
export const subscriberSorts = ['date_desc', 'date_asc', 'email_asc', 'email_desc'] as const
export const listSubscribersSchema = z.object({
  search,
  /** The day in India they subscribed. */
  on: dayRangeSchema.shape.from,
  sort: z.enum(subscriberSorts).default('date_desc'),
  first: z.coerce.number().int().min(1).max(5_000).default(5_000),
})
export const subscriberListSchema = z.object({
  subscribers: z.array(z.object({ id: z.uuid(), email: z.string(), createdAt: z.iso.datetime() })),
  total: count,
})
export type SubscriberList = z.infer<typeof subscriberListSchema>

/* ---------- Feedback about the app ---------- */

export const feedbackInputSchema = z.object({
  rating: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  comment: z.string().trim().max(2000).default(''),
  /** What it is about, such as "Delivery". */
  category: z.string().trim().max(60).default(''),
})
export const listFeedbackSchema = z
  .object({
    ...dayRangeSchema.shape,
    rating: z.coerce.number().int().min(1).max(5).optional(),
    role: z.enum(accountRoles).optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], message: 'The end date is before the start date.' })
export const feedbackSchema = z.object({
  id: z.uuid(),
  role: z.enum(accountRoles),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  rating: count,
  comment: z.string(),
  category: z.string(),
  createdAt: z.iso.datetime(),
})
export type Feedback = z.infer<typeof feedbackSchema>
export const feedbackListSchema = z.object({
  /** The newest first, at most 500. */
  feedback: z.array(feedbackSchema),
  /** Of everything that matches the filters. */
  stats: z.object({ total: count, average: z.number(), lowest: count, highest: count }),
})
export type FeedbackList = z.infer<typeof feedbackListSchema>

/* ---------- Safety and emergency ---------- */

export const safetyStatuses = ['open', 'in_progress', 'resolved'] as const
/** The most urgent first. */
export const safetyPriorities = ['critical', 'high', 'medium', 'low'] as const
export type SafetyStatus = (typeof safetyStatuses)[number]
export type SafetyPriority = (typeof safetyPriorities)[number]

export const safetyInputSchema = z.object({
  category: z.string().trim().max(40).default(''),
  description: z.string().trim().min(3, 'Tell us what happened.').max(4000),
  /** One of the person's own grocery orders. */
  orderId: z.uuid().optional(),
  location: locationSchema.optional(),
})
export const listSafetySchema = z.object({
  search,
  status: z.enum(safetyStatuses).optional(),
  priority: z.enum(safetyPriorities).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
})
export const SAFETY_PAGE = 12
export const safetyReportSchema = z.object({
  id: z.uuid(),
  role: z.enum(accountRoles),
  name: z.string(),
  phone: z.string(),
  category: z.string(),
  description: z.string(),
  orderNumber: z.string(),
  location: locationSchema.nullable(),
  status: z.enum(safetyStatuses),
  priority: z.enum(safetyPriorities),
  createdAt: z.iso.datetime(),
})
export type SafetyReport = z.infer<typeof safetyReportSchema>
export const safetyListSchema = z.object({
  /** Not resolved first, then the most urgent, then the newest. */
  reports: z.array(safetyReportSchema),
  total: count,
  stats: z.object({ open: count, inProgress: count, resolved: count, criticalOpen: count }),
})
export type SafetyList = z.infer<typeof safetyListSchema>
export const safetyChangeSchema = z
  .object({ status: z.enum(safetyStatuses).optional(), priority: z.enum(safetyPriorities).optional() })
  .refine((change) => change.status || change.priority, 'Say what to change.')
export type SafetyChange = z.infer<typeof safetyChangeSchema>
