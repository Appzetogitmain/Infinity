import { z } from 'zod'

/**
 * Contracts for messages inside the apps (M02). Nothing here is a push, an SMS or an e-mail:
 * the apps ask for these messages.
 */

/* ---------- Messages an admin sends ---------- */

export const notificationAudiences = ['all', 'customers', 'restaurants', 'drivers', 'selected'] as const
export type NotificationAudience = (typeof notificationAudiences)[number]

export const notificationInputSchema = z
  .object({
    title: z.string().trim().min(2, 'Enter a title.').max(120),
    message: z.string().trim().min(2, 'Enter a message.').max(1000),
    audience: z.enum(notificationAudiences),
    /** Only for "selected". */
    accountIds: z.array(z.uuid()).max(1000).default([]),
  })
  .refine((n) => n.audience !== 'selected' || n.accountIds.length > 0, {
    path: ['accountIds'],
    message: 'Choose at least one person.',
  })
export type NotificationInput = z.infer<typeof notificationInputSchema>

export const notificationSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  message: z.string(),
  audience: z.enum(notificationAudiences),
  /** Accounts that could read it when it was sent. */
  recipientCount: z.number().int(),
  createdAt: z.string(),
})
export type NotificationDto = z.infer<typeof notificationSchema>

export const findRecipientsSchema = z.object({ search: z.string().trim().max(60).default('') })
export const recipientSchema = z.object({
  accountId: z.uuid(),
  kind: z.enum(['customer', 'restaurant', 'driver']),
  name: z.string(),
  phone: z.string(),
})
export type RecipientDto = z.infer<typeof recipientSchema>

/* ---------- Words for each step of an order ---------- */

/** The order states a customer gets a message for. */
export const messageStates = [
  'confirmed', 'preparing', 'ready_for_pickup', 'reached_pickup', 'picked_up', 'reached_drop', 'delivered',
  'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin',
] as const
export type MessageState = (typeof messageStates)[number]

/** Empty words use the built-in ones. {orderId} and {reason} are filled in. */
const wordsSchema = z.object({
  isEnabled: z.boolean().default(true),
  title: z.string().trim().max(80).default(''),
  message: z.string().trim().max(240).default(''),
})
export const orderMessagesInputSchema = z.partialRecord(z.enum(messageStates), wordsSchema)
export type OrderMessagesInput = z.infer<typeof orderMessagesInputSchema>
export const orderMessageSchema = wordsSchema.extend({
  state: z.enum(messageStates),
  label: z.string(),
  defaultTitle: z.string(),
  defaultMessage: z.string(),
})
export type OrderMessageDto = z.infer<typeof orderMessageSchema>

/* ---------- Which messages the system gives ---------- */

export const channelKeys = [
  'customer_order_status', 'customer_support',
  'restaurant_new_order', 'restaurant_order_cancelled', 'restaurant_support',
  'driver_order_cancelled', 'driver_support',
] as const
export type ChannelKey = (typeof channelKeys)[number]
export const channelsInputSchema = z.partialRecord(z.enum(channelKeys), z.boolean())
export type ChannelsInput = z.infer<typeof channelsInputSchema>
export const channelSchema = z.object({
  key: z.enum(channelKeys),
  audience: z.enum(['customer', 'restaurant', 'driver']),
  topic: z.string(),
  description: z.string(),
  /** Always on. */
  isLocked: z.boolean(),
  isOn: z.boolean(),
})
export type ChannelDto = z.infer<typeof channelSchema>

/* ---------- What the apps read ---------- */

export const inboxItemSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['announcement', 'order', 'support']),
  title: z.string(),
  message: z.string(),
  /** The order it is about. */
  orderId: z.uuid().nullable(),
  createdAt: z.string(),
})
export type InboxItemDto = z.infer<typeof inboxItemSchema>
/** The newest 50, the newest first. */
export const inboxSchema = z.array(inboxItemSchema)
