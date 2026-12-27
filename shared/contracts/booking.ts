import { z } from 'zod'

/** Working hours for every module that books people, chairs or rooms. Times are Indian time. */
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
export type Weekday = (typeof weekdays)[number]

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')
const openTimesSchema = z
  .array(
    z.object({ open: time, close: time }).refine((slot) => slot.close > slot.open, {
      path: ['close'],
      message: 'The closing time must be after the opening time.',
    })
  )
  .max(5)
  .refine((slots) => {
    const sorted = [...slots].sort((a, b) => a.open.localeCompare(b.open))
    return sorted.every((slot, i) => i === 0 || slot.open >= sorted[i - 1]!.close)
  }, 'These times overlap.')

/** A missing day is closed. */
export const weekHoursSchema = z.partialRecord(z.enum(weekdays), openTimesSchema)
export type WeekHours = z.infer<typeof weekHoursSchema>

/** Dates that differ from the week. No slots: closed that day. */
export const dayExceptionsSchema = z
  .array(z.object({ date: z.iso.date(), slots: openTimesSchema.default([]), reason: z.string().trim().max(120).default('') }))
  .max(120)
  .refine((days) => new Set(days.map((day) => day.date)).size === days.length, 'A date is in the list twice.')
export type DayExceptions = z.infer<typeof dayExceptionsSchema>
