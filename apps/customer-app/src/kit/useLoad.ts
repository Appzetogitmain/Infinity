import { useCallback, useEffect, useRef, useState } from 'react'

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'

// What was loaded under a key, for as long as the app runs.
const kept = new Map<string, unknown>()
/** Keeps something that is known already, such as a product from a list, so its page opens without waiting. */
export const remember = (key: string, data: unknown) => void kept.set(key, data)
export const recall = <T>(key: string) => kept.get(key) as T | undefined

/**
 * Loads data when `load` changes, and again every `repeat` milliseconds when that is given.
 * `load` must be stable (useCallback). The last data stays visible while new data loads, and when asking again fails.
 * When `load` changed and fails, the data is gone: it was the answer to something else, and the page can show the error.
 *
 * With a `key` the data is remembered: a page that opens again shows it at once and loads the new data quietly.
 * The key must name everything the answer depends on, such as the place.
 */
export function useLoad<T>(load: () => Promise<T>, repeat = 0, key = '') {
  const [state, setState] = useState<{ data?: T; error?: string; loaded?: () => Promise<T> }>({})
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    try {
      const data = await load()
      if (key) kept.set(key, data)
      if (turn === latest.current) setState({ data, loaded: load })
    } catch (error) {
      if (turn === latest.current) {
        setState((now) => ({
          data: now.loaded === load ? now.data : (kept.get(key) as T | undefined),
          error: messageOf(error),
          loaded: load,
        }))
      }
    }
  }, [key, load])

  useEffect(() => {
    void reload()
    if (!repeat) return
    const timer = setInterval(() => void reload(), repeat)
    return () => clearInterval(timer)
  }, [reload, repeat])

  const isFresh = state.loaded === load
  const remembered = key && kept.has(key) ? (kept.get(key) as T) : undefined
  return {
    data: isFresh ? state.data : (remembered ?? state.data),
    error: state.error,
    isLoading: !isFresh && remembered === undefined,
    reload,
  }
}
