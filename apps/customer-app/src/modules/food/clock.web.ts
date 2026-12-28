import type { openClock as phoneClock } from './clock'

/** The browser preview has no clock, so the page shows times to tap. */
export const openClock: typeof phoneClock = () => false
