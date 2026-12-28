import type { FitnessVenueClosure, FitnessMembership } from '@/generated/prisma/client'
import { fromDate } from './rules'

const day = (date: Date | null) => date && fromDate(date)

export const closedOf = (closures: Pick<FitnessVenueClosure, 'fromDay' | 'toDay'>[]) =>
  closures.map(({ fromDay, toDay }) => ({ from: fromDate(fromDay), to: fromDate(toDay) }))

type Dates = Pick<FitnessMembership, 'startDay' | 'endDay' | 'frozenDays' | 'closedDays' | 'freezeFrom' | 'freezeTo'>

/** The days of a membership as text, the way the rules count with them. Give the closures of its venue where they matter. */
export const termOf = (row: Dates, closures: Pick<FitnessVenueClosure, 'fromDay' | 'toDay'>[] = []) => ({
  startDay: fromDate(row.startDay),
  endDay: fromDate(row.endDay),
  frozenDays: row.frozenDays,
  closedDays: row.closedDays,
  closed: closedOf(closures),
  freezeFrom: day(row.freezeFrom),
  freezeTo: day(row.freezeTo),
})
