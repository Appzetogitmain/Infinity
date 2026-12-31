import { useState } from 'react'
import { indianDay } from './lists'

/** The periods of a dashboard, the same in every module. */

export const boardPeriods = ['overall', 'today', 'week', 'month', 'year'] as const
export type BoardPeriod = (typeof boardPeriods)[number]
export const periodNames: Record<BoardPeriod, string> = { overall: 'Overall', today: 'Today', week: 'Last 7 days', month: 'Last 30 days', year: 'This year' }

/** The days of a period, as the server wants them. */
export function periodDays(period: BoardPeriod): { from?: string; to?: string } {
  if (period === 'overall') return {}
  const from = { today: indianDay(), week: indianDay(6), month: indianDay(29), year: `${indianDay().slice(0, 4)}-01-01` }[period]
  return { from, to: indianDay() }
}

/** What the profit panel shows: the days of the month of the chosen day, or the months of its year. */
export function useProfitChoice() {
  const [by, setBy] = useState<'day' | 'month'>('day')
  const [day, setDay] = useState(() => indianDay())
  return { by, setBy, day, setDay, range: by === 'day' ? { month: day.slice(0, 7) } : { year: day.slice(0, 4) } }
}
export type ProfitChoice = ReturnType<typeof useProfitChoice>
