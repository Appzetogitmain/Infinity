import { useSyncExternalStore } from 'react'

/** Tells the page behind the splash when the splash has closed. No screens here. */
let landings = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The splash has closed. */
export function landMoney() {
  landings++
  listeners.forEach((listener) => listener())
}
export const useLandings = () => useSyncExternalStore(subscribe, () => landings)
