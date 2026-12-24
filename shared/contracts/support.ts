import { z } from 'zod'
import { accountRoles, phoneSchema } from './accounts'
import { imageSchema } from './files'

/**
 * Contracts for help and support: tickets, enquiries, complaints and requests for help with an order.
 * They are one thing in the database, told apart by `kind`, and every module shares them.
 */
export const supportKinds = ['ticket', 'enquiry', 'complaint', 'order_help'] as const
export type SupportKind = (typeof supportKinds)[number]

export const supportStatuses = ['open', 'in_progress', 'resolved', 'closed'] as const
export type SupportStatus = (typeof supportStatuses)[number]

export const supportPriorities = ['low', 'normal', 'high'] as const
export type SupportPriority = (typeof supportPriorities)[number]

export const supportAuthorKinds = [...accountRoles, 'staff'] as const
export type SupportAuthorKind = (typeof supportAuthorKinds)[number]

/** A module id such as "food". "" means the whole app. The server checks that the module exists. */
const moduleSchema = z.string().max(40).regex(/^[a-z0-9-]*$/, 'This is not a module.')
const messageText = z.string().trim().min(1, 'Write a message.').max(2000)
const limitSchema = z.coerce.number().int().min(1).max(200).default(100)

/** A signed-in customer, partner or driver asks for help. */
export const openTicketSchema = z
  .object({
    kind: z.enum(supportKinds).default('ticket'),
    module: moduleSchema.default(''),
    /** The order it is about. Needed for "order_help". */
    orderId: z.uuid().optional(),
    /** What a complaint is about, such as "restaurant", "store" or "driver", and the id of that thing. */
    subjectType: z.string().trim().max(30).regex(/^[a-z_]*$/, 'Use small letters.').default(''),
    subjectId: z.uuid().optional(),
    /** A short category the app offers, such as "Late delivery". */
    topic: z.string().trim().max(40).default(''),
    subject: z.string().trim().min(3, 'Say in a few words what it is about.').max(120),
    message: z.string().trim().min(10, 'Please describe the problem in a few words.').max(2000),
    photo: imageSchema.default(''),
  })
  .refine((input) => input.kind !== 'order_help' || input.orderId, {
    path: ['orderId'],
    message: 'Choose the order you need help with.',
  })
  .refine((input) => Boolean(input.subjectType) === Boolean(input.subjectId), {
    path: ['subjectId'],
    message: 'Say what the complaint is about.',
  })
export type OpenTicketInput = z.infer<typeof openTicketSchema>

/** A message from the contact form. No login, so every field is short. */
export const enquirySchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  phone: phoneSchema,
  message: z.string().trim().min(10, 'Please write a few words.').max(1000),
  module: moduleSchema.default(''),
})
export type EnquiryInput = z.infer<typeof enquirySchema>

export const replySchema = z.object({ body: messageText, photo: imageSchema.default('') })
export type ReplyInput = z.infer<typeof replySchema>

/** The filters of someone's own list in the apps. */
export const listOwnTicketsSchema = z.object({
  module: moduleSchema.optional(),
  kind: z.enum(supportKinds).optional(),
  status: z.enum(supportStatuses).optional(),
  limit: limitSchema,
})
export type ListOwnTicketsInput = z.infer<typeof listOwnTicketsSchema>

/** The filters of the admin lists. `search` looks in the number, name, phone and subject. */
export const listTicketsSchema = listOwnTicketsSchema.extend({ search: z.string().trim().max(80).optional() })
export type ListTicketsInput = z.infer<typeof listTicketsSchema>

/** The counts of the admin tabs are for one module and kind. */
export const supportSummaryFilterSchema = listTicketsSchema.pick({ module: true, kind: true })
export type SupportSummaryFilter = z.infer<typeof supportSummaryFilterSchema>

/** What staff can change on a ticket. `assigneeId: null` takes it away from the person working on it. */
export const updateTicketSchema = z
  .object({
    status: z.enum(supportStatuses),
    priority: z.enum(supportPriorities),
    assigneeId: z.uuid().nullable(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to change.')
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>

export const supportMessageSchema = z.object({
  id: z.uuid(),
  authorKind: z.enum(supportAuthorKinds),
  /** The apps see "Support" here, not the name of the staff member. */
  authorName: z.string(),
  body: z.string(),
  photo: z.string(),
  createdAt: z.iso.datetime(),
})
export type SupportMessageDto = z.infer<typeof supportMessageSchema>

/** One row of a list. */
export const supportTicketSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  kind: z.enum(supportKinds),
  module: z.string(),
  /** `accountId` and `role` are null for an enquiry sent without signing in. */
  openedBy: z.object({
    accountId: z.uuid().nullable(),
    role: z.enum(accountRoles).nullable(),
    name: z.string(),
    phone: z.string(),
  }),
  orderId: z.uuid().nullable(),
  subjectType: z.string(),
  subjectId: z.uuid().nullable(),
  topic: z.string(),
  subject: z.string(),
  status: z.enum(supportStatuses),
  priority: z.enum(supportPriorities),
  /** The staff member working on it. Always null in the apps. */
  assignee: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  lastMessageAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
})
export type SupportTicketDto = z.infer<typeof supportTicketSchema>

/** A ticket with its conversation, oldest message first. */
export const supportTicketDetailSchema = supportTicketSchema.extend({ messages: z.array(supportMessageSchema) })
export type SupportTicketDetailDto = z.infer<typeof supportTicketDetailSchema>

/** What the contact form gets back: only the number to quote, because the sender is not signed in. */
export const enquirySentSchema = z.object({ number: z.string() })

/** How many tickets are in each status. */
export const supportSummarySchema = z.object({
  open: z.number().int(),
  in_progress: z.number().int(),
  resolved: z.number().int(),
  closed: z.number().int(),
})
export type SupportSummaryDto = z.infer<typeof supportSummarySchema>
