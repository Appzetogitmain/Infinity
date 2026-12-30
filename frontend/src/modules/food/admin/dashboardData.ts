import { useCallback, useState } from 'react'
import type { FoodState } from '@shared/contracts/food'
import { foodDashboardSchema, foodProfitSchema, type DashboardPeriod, type FoodDashboard } from '@shared/contracts/food/order-desk'
import { useLoad } from '../../../shell/useLoad'
import { api } from './parts'
import { indianDay } from './reportParts'

/** What the Food dashboard and the orders overview share. */

export const home = '/admin/modules/food'
export const periodNames: Record<DashboardPeriod, string> = {
  overall: 'Overall',
  today: 'Today',
  week: 'Last 7 days',
  month: 'Last 30 days',
  year: 'This year',
}

/** The numbers of the chosen period and zone. */
export function useDashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('overall')
  const [zoneId, setZoneId] = useState('')
  const fetchDashboard = useCallback(
    () => api(`/dashboard?period=${period}${zoneId && `&zoneId=${zoneId}`}`, foodDashboardSchema),
    [period, zoneId]
  )
  return { period, setPeriod, zoneId, setZoneId, state: useLoad(fetchDashboard) }
}

/** Profit and loss: the days of the month of the chosen day, or the months of its year. */
export function useProfit(zoneId: string) {
  const [by, setBy] = useState<'day' | 'month'>('day')
  const [day, setDay] = useState(() => indianDay())
  const range = by === 'day' ? `month=${day.slice(0, 7)}` : `year=${day.slice(0, 4)}`
  const fetchProfit = useCallback(() => api(`/dashboard/profit?${range}${zoneId && `&zoneId=${zoneId}`}`, foodProfitSchema), [range, zoneId])
  return { by, setBy, day, setDay, state: useLoad(fetchProfit) }
}

/** The days of a period, for the lists and reports that ask for days. */
export function daysOf(period: DashboardPeriod) {
  if (period === 'overall') return {}
  const from = { today: indianDay(), week: indianDay(6), month: indianDay(29), year: `${indianDay().slice(0, 4)}-01-01` }[period]
  return { from, to: indianDay() }
}

/** This year's months up to this one. The months to come have no numbers yet, so no line is drawn to them. */
export const soFar = (months: FoodDashboard['months']) => months.slice(0, Number(indianDay().slice(5, 7)))

/** How many orders are in these statuses, or in all of them. */
export const count = ({ byStatus }: FoodDashboard, ...states: FoodState[]) =>
  (states.length ? states : (Object.keys(byStatus) as FoodState[])).reduce((sum, state) => sum + (byStatus[state] ?? 0), 0)
export const cancelled: FoodState[] = ['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']
export const inKitchen: FoodState[] = ['confirmed', 'preparing', 'ready_for_pickup']
export const onTheWay: FoodState[] = ['reached_pickup', 'picked_up', 'reached_drop']
