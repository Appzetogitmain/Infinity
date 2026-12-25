import { useSyncExternalStore } from 'react'

/** Joins the wallet of the top bar and the splash, whose money flies into it. No screens here. */
type Spot = { x: number; y: number }
let spot: Spot | undefined
let landings = 0
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Where the wallet is on the screen. */
export function setWalletSpot(next: Spot) {
  if (next.x === spot?.x && next.y === spot.y) return
  spot = next
  tell()
}
export const useWalletSpot = () => useSyncExternalStore(subscribe, () => spot)

/** The splash has closed: its money is in the wallet. */
export function landMoney() {
  landings++
  tell()
}
export const useLandings = () => useSyncExternalStore(subscribe, () => landings)
