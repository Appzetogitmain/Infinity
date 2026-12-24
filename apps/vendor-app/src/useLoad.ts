import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'

/** Answers kept while the app is open, so a page that was open before shows at once and refreshes behind. */
const kept = new Map<string, unknown>()
/** Call on logout: the next person must not see these. */
export const forgetLoaded = () => kept.clear()

/**
 * Loads data when `load` changes, and again every `repeat` milliseconds when that is given.
 * `load` must be stable (useCallback). The last data stays visible while new data loads or fails.
 * Nothing is asked while the app is in the background; coming back asks at once.
 * With `keep`, the last answer is remembered under that name for the next time the page opens.
 */
export function useLoad<T>(load: () => Promise<T>, repeat = 0, keep?: string) {
  const [state, setState] = useState<{ data?: T; error?: string; loaded?: () => Promise<T> }>(() =>
    keep && kept.has(keep) ? { data: kept.get(keep) as T } : {}
  )
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    try {
      const data = await load()
      if (turn !== latest.current) return
      if (keep) kept.set(keep, data)
      setState({ data, loaded: load })
    } catch (error) {
      if (turn === latest.current) {
        setState((now) => ({ ...now, error: messageOf(error), loaded: load }))
      }
    }
  }, [load, keep])

  /** Changes what is on screen before the server answers. An answer already on its way is dropped, because it is older. */
  const change = useCallback((next: (data: T) => T) => {
    latest.current++
    setState((now) => (now.data === undefined ? now : { ...now, data: next(now.data) }))
  }, [])

  useEffect(() => {
    void reload()
    if (!repeat) return
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void reload()
    }, repeat)
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload()
    })
    return () => {
      clearInterval(timer)
      listener.remove()
    }
  }, [reload, repeat])

  return { data: state.data, error: state.error, isLoading: state.loaded !== load, reload, change }
}

/** Runs one action at a time. A second tap while the first is still running does nothing. */
export function useBusy() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await action()
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])
  return [busy, run] as const
}
