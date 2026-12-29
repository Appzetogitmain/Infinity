import {
  messageStates, type ChannelDto, type ChannelKey, type ChannelsInput, type MessageState, type OrderMessageDto,
  type OrderMessagesInput,
} from '@contracts/food/notifications'

/** What the system tells people in the apps, and the words it uses. Nothing here reads the database. */

type Words = { label: string; title: string; message: string }

/** The built-in words for each step of an order, used while the admin wrote none. */
export const builtInWords: Record<MessageState, Words> = {
  confirmed: { label: 'Order confirmed', title: 'Order confirmed', message: 'The restaurant accepted your order.' },
  preparing: { label: 'Order being prepared', title: 'Preparing your order', message: 'The kitchen has started on your food.' },
  ready_for_pickup: { label: 'Order ready', title: 'Your order is ready', message: 'Your food is packed and waiting for the rider.' },
  reached_pickup: { label: 'Rider at the restaurant', title: 'Rider at the restaurant', message: 'Your rider has reached the restaurant.' },
  picked_up: { label: 'Out for delivery', title: 'Out for delivery', message: 'Your rider has picked up your order.' },
  reached_drop: { label: 'Rider has arrived', title: 'Your rider has arrived', message: 'Your rider is at your door.' },
  delivered: { label: 'Order delivered', title: 'Order delivered', message: 'Enjoy your meal!' },
  cancelled_by_customer: { label: 'Cancelled by the customer', title: 'Order cancelled', message: 'Your order was cancelled.' },
  cancelled_by_restaurant: {
    label: 'Cancelled by the restaurant',
    title: 'Order cancelled',
    message: 'The restaurant could not take your order.',
  },
  cancelled_by_admin: { label: 'Cancelled by support', title: 'Order cancelled', message: 'Your order was cancelled.' },
}

/** Said instead for a takeaway, also when the admin wrote other words: those speak of a rider. */
const takeawayWords: Partial<Record<MessageState, Omit<Words, 'label'>>> = {
  ready_for_pickup: { title: 'Your order is ready', message: 'Your food is packed. Collect it from the restaurant.' },
  delivered: { title: 'Order collected', message: 'Enjoy your meal!' },
}

export const orderMessages = (saved: OrderMessagesInput): OrderMessageDto[] =>
  messageStates.map((state) => ({
    state,
    label: builtInWords[state].label,
    isEnabled: saved[state]?.isEnabled ?? true,
    title: saved[state]?.title ?? '',
    message: saved[state]?.message ?? '',
    defaultTitle: builtInWords[state].title,
    defaultMessage: builtInWords[state].message,
  }))

/** Fills {orderId} and {reason}. Without a reason the gap closes, so no double space is left. */
const fill = (words: string, order: { number: string; reason: string }) =>
  words
    .replaceAll('{orderId}', () => order.number)
    .replaceAll('{reason}', () => order.reason)
    .replace(/ {2,}/g, ' ')
    .trim()

/** What the customer reads for one step. The built-in title also says which order it is. */
export function orderWords(saved: OrderMessagesInput, state: MessageState, order: { number: string; reason: string; isTakeaway?: boolean }) {
  const own = order.isTakeaway ? takeawayWords[state] : undefined
  const { title, message } = own ?? builtInWords[state]
  return {
    title: fill((!own && saved[state]?.title) || `${title} (#{orderId})`, order),
    message: fill((!own && saved[state]?.message) || message, order),
  }
}

/** The steps that give a message now. */
export const enabledStates = (saved: OrderMessagesInput) => messageStates.filter((state) => saved[state]?.isEnabled ?? true)

type Channel = Omit<ChannelDto, 'isOn'>
const channel = (key: ChannelKey, audience: Channel['audience'], topic: string, description: string, isLocked = false): Channel => ({
  key, audience, topic, description, isLocked,
})

export const channels: Channel[] = [
  channel('customer_order_status', 'customer', 'Order status updates', 'Confirmed, preparing, out for delivery, delivered, cancelled.'),
  channel('customer_support', 'customer', 'Support replies', 'When support answers a ticket.'),
  channel('restaurant_new_order', 'restaurant', 'New order received', 'A new order to accept.', true),
  channel('restaurant_order_cancelled', 'restaurant', 'Order cancelled', 'The customer or an admin cancelled an order.'),
  channel('restaurant_support', 'restaurant', 'Support replies', 'When support answers a ticket.'),
  channel('driver_order_cancelled', 'driver', 'Order cancelled', 'An order the delivery partner was delivering was cancelled.'),
  channel('driver_support', 'driver', 'Support replies', 'When support answers a ticket.'),
]

/** A channel is on until an admin switches it off. A locked one is always on. */
export const channelsView = (saved: ChannelsInput): ChannelDto[] =>
  channels.map((one) => ({ ...one, isOn: one.isLocked || (saved[one.key] ?? true) }))
