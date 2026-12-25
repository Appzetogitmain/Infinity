import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { foodOrderSchema } from '@shared/contracts/food'
import type { FoodOrderDto, FoodState } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import { messageOf } from '../../useLoad'
import { moved, startOfDay } from './model'

const listSchema = z.array(foodOrderSchema)
const pathOf = (shopId: string) => `/food/partner/restaurants/${shopId}/orders`

/** How often the open app asks for orders. */
export const REFRESH_MS = 5000
/** The server gives at most this many orders in one answer. */
export const PAGE = 100

export type LiveOrders = {
  /** The latest orders, newest first. Undefined until the first answer. */
  orders: FoodOrderDto[] | undefined
  error: string | undefined
  /** Orders with a change on its way to the server. Their buttons must not work. */
  busy: ReadonlySet<string>
  reload: () => Promise<void>
  /** Changes the status. The screen changes at once and goes back, with a message, when the server refuses. */
  move: (order: FoodOrderDto, to: FoodState, reason?: string) => Promise<boolean>
  /** Asks the delivery partners again. Throws with the server's reason when it refuses. */
  resend: (order: FoodOrderDto) => Promise<void>
}

/**
 * The orders of a restaurant, kept fresh: read every 5 seconds while the app is open, at once when it comes
 * back from the background, and at once after every change. Nothing is asked while the app is in the background.
 */
export function useOrders(shopId: string, onRefused: (message: string) => void): LiveOrders {
  const base = pathOf(shopId)
  const [state, setState] = useState<{ orders?: FoodOrderDto[]; error?: string }>({})
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set())
  const moving = useRef(new Set<string>()) // blocks a second tap before the screen has drawn the first
  const asked = useRef(0) // an answer is used only when no newer request or change came after it
  const waiting = useRef(false)

  const read = useCallback(
    async (force: boolean) => {
      if (waiting.current && !force) return // a slow connection must not stack requests
      waiting.current = true
      const turn = ++asked.current
      try {
        const list = await api(`${base}?limit=${PAGE}`, listSchema)
        if (turn !== asked.current) return
        // An order that is being changed keeps what the screen shows: this answer may be older than the change.
        const held = new Set(moving.current)
        setState((now) => ({
          orders: list.map((order) => (held.has(order.id) && now.orders?.find(({ id }) => id === order.id)) || order),
        }))
      } catch (e) {
        if (turn === asked.current) setState((now) => ({ ...now, error: messageOf(e) }))
      } finally {
        if (turn === asked.current) waiting.current = false
      }
    },
    [base]
  )
  const reload = useCallback(() => read(true), [read])

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    const start = () => {
      if (timer) return
      void read(true)
      timer = setInterval(() => void read(false), REFRESH_MS)
    }
    const stop = () => {
      clearInterval(timer)
      timer = undefined
    }
    if (AppState.currentState !== 'background') start()
    const listener = AppState.addEventListener('change', (next) => (next === 'active' ? start() : stop()))
    return () => {
      stop()
      listener.remove()
    }
  }, [read])

  const move = useCallback(
    async (order: FoodOrderDto, to: FoodState, reason?: string) => {
      if (moving.current.has(order.id)) return false
      moving.current.add(order.id)
      setBusy(new Set(moving.current))
      asked.current++ // an answer already on its way is older than this change
      const show = (next: FoodOrderDto) =>
        setState((now) => ({ ...now, orders: now.orders?.map((old) => (old.id === next.id ? next : old)) }))
      show(moved(order, to, reason, new Date().toISOString()))
      let isDone = true
      try {
        show(await api(`${base}/${order.id}/status`, foodOrderSchema, { body: { to, ...(reason ? { reason } : {}) }, method: 'POST' }))
      } catch (e) {
        isDone = false
        show(order)
        onRefused(`Order #${order.number} was not changed. ${messageOf(e)}`)
      }
      moving.current.delete(order.id)
      setBusy(new Set(moving.current))
      void read(true)
      return isDone
    },
    [base, onRefused, read]
  )

  const resend = useCallback(
    async (order: FoodOrderDto) => {
      try {
        const next = await api(`${base}/${order.id}/resend`, foodOrderSchema, { method: 'POST' })
        setState((now) => ({ ...now, orders: now.orders?.map((old) => (old.id === next.id ? next : old)) }))
      } finally {
        // Also after a refusal: a delivery partner may have taken the order in the meantime.
        void read(true)
      }
    },
    [base, read]
  )

  return { busy, error: state.error, move, orders: state.orders, reload, resend }
}

export const HISTORY_DAYS = 30
const MAX_PAGES = 5

export type History = {
  /** Orders placed in the last 30 days, newest first. */
  orders: FoodOrderDto[]
  /** False when there were more orders than the app reads (500), so the oldest days are missing. */
  isComplete: boolean
}

/** The orders of the last 30 days, for the Past tab and for every number and chart. */
export async function loadHistory(shopId: string): Promise<History> {
  const since = startOfDay(new Date(), HISTORY_DAYS - 1).toISOString()
  let orders: FoodOrderDto[] = []
  let isComplete = false
  for (let page = 0; page < MAX_PAGES && !isComplete; page++) {
    const before = orders.at(-1)?.createdAt
    const rows = await api(`${pathOf(shopId)}?limit=${PAGE}${before ? `&before=${encodeURIComponent(before)}` : ''}`, listSchema)
    orders = [...orders, ...rows]
    const oldest = rows.at(-1)
    isComplete = rows.length < PAGE || !oldest || oldest.createdAt < since
  }
  return { isComplete, orders: orders.filter((order) => order.createdAt >= since) }
}
