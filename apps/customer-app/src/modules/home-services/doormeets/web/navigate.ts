import { Linking } from 'react-native'

// The pages of this module, in place of React Navigation: a list with the newest page last.
export type PageParams = { path: string; state?: unknown }
export type Entry = { key: number; params: PageParams }
export const HOME = '/user/home'

let nextKey = 1
const entry = (params: PageParams): Entry => ({ key: nextKey++, params })
let stack: Entry[] = [entry({ path: HOME })]
let leave = () => {}
/** When the page last changed: a quick second tap on Back is meant for that page, not for leaving the module. */
let changedAt = 0
const QUICK_MS = 600
const listeners = new Set<() => void>()
const show = (next: Entry[]) => {
  stack = next
  changedAt = Date.now()
  listeners.forEach((listener) => listener())
}

export const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const currentStack = () => stack
export const currentParams = () => stack.at(-1)?.params ?? { path: HOME }
export const currentPath = () => currentParams().path
/** A fresh start each time the module opens. `onLeave` goes back to the rest of Infinity. */
export const start = (onLeave: () => void) => {
  leave = onLeave
  show([entry({ path: HOME })])
}
export const leaveModule = () => {
  if (Date.now() - changedAt > QUICK_MS) leave()
}

// Pages Infinity already has: these go back to it.
const infinityPages = /^\/user\/(login|signup|welcome|update-profile|manage-payment-methods)$/

/** The navigate() of the website: a path, or -1 to go back. */
export const go = (to: unknown, options: { replace?: boolean; state?: unknown } = {}) => {
  if (typeof to === 'number') {
    if (stack.length > 1) show(stack.slice(0, -1))
    else if (currentPath() !== HOME) show([entry({ path: HOME })])
    else leaveModule()
    return
  }
  const target = to as { pathname?: string; search?: string; state?: unknown }
  const text = typeof to === 'object' ? `${target.pathname ?? currentPath().split('?')[0]}${target.search ?? ''}` : String(to)
  if (/^https?:/.test(text) && !/infinitysuperapp\.com/.test(text)) return void Linking.openURL(text).catch(() => {})
  let path = text.replace(/^https?:\/\/infinitysuperapp\.com/, '') || '/'
  if (!path.startsWith('/')) path = `${currentPath().split('?')[0]?.replace(/\/[^/]*$/, '')}/${path}`
  if (infinityPages.test(path.split('?')[0] ?? '')) return leave()
  const params = { path, state: options.state ?? target?.state }
  if (/^\/(user\/?)?(home\/?)?$/i.test(path.split('?')[0] ?? '')) show([entry({ ...params, path: HOME })])
  else show([...(options.replace ? stack.slice(0, -1) : stack), entry(params)])
}
