import { useEffect, useSyncExternalStore } from 'react'
import api from './doormeets/web-app/services/api'

/** A message about a booking, as `bridge.ts` gives it to the pages. */
export type HomeNotice = { _id: string; title: string; message: string; isRead: boolean; createdAt: string; bookingId: string | null }

let count = 0
const listeners = new Set<() => void>()
const set = (next: number) => {
  if (next === count) return
  count = next
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export async function fetchNotices() {
  const { data } = await api.get('/notifications/user')
  set(data.unreadCount as number)
  return data.data as HomeNotice[]
}
export async function markRead(id: string) {
  await api.put(`/notifications/${id}/read`)
  await fetchNotices()
}
export async function markAllRead() {
  await api.put('/notifications/read-all')
  await fetchNotices()
}

const MINUTE = 60_000
/** How many messages are new. Asked for now and then while a bell is on the screen. */
export function useUnread() {
  useEffect(() => {
    const ask = () => void fetchNotices().catch(() => {}) // the dot can wait for the next time
    ask()
    const timer = setInterval(ask, MINUTE)
    return () => clearInterval(timer)
  }, [])
  return useSyncExternalStore(subscribe, () => count)
}
