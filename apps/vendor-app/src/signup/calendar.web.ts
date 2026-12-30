import type { openCalendar as phoneCalendar } from './calendar'

/** The browser preview has no calendar of the phone, so the day is typed. */
export const hasCalendar = false
export const openCalendar: typeof phoneCalendar = () => {}
