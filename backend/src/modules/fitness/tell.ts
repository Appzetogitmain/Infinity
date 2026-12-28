import { pushNotice } from '@/core/notifications/push'

/** Messages to the customer's phone. Nothing waits for them, and one that is not sent changes nothing. */
export type Told = { customerId: string; orderId: string }

export const tell = ({ customerId, orderId }: Told, title: string, body: string) =>
  void pushNotice([customerId], { key: `fitness:${orderId}`, title, body })

/** "5 Jan, 6:30 pm", in India. */
export const moment = (at: Date) =>
  at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** "5 Jan" */
export const dayName = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })
