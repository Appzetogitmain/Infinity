import type { FitnessMembership } from '@/generated/prisma/client'
import { fromDate } from './rules'

const day = (date: Date | null) => date && fromDate(date)

/** The days of a membership as text, the way the rules count with them. */
export const termOf = (row: Pick<FitnessMembership, 'startDay' | 'endDay' | 'frozenDays' | 'freezeFrom' | 'freezeTo'>) => ({
  startDay: fromDate(row.startDay),
  endDay: fromDate(row.endDay),
  frozenDays: row.frozenDays,
  freezeFrom: day(row.freezeFrom),
  freezeTo: day(row.freezeTo),
})
