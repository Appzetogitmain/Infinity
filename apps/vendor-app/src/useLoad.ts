import { useCallback, useEffect, useRef, useState } from 'react'

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.'

/**
 * Loads data when `load` changes, and again every `repeat` milliseconds when that is given.
 * `load` must be stable (useCallback). The last data stays visible while new data loads or fails.
 */
export function useLoad<T>(load: () => Promise<T>, repeat = 0) {
  const [state, setState] = useState<{ data?: T; error?: string; loaded?: () => Promise<T> }>({})
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    try {
      const data = await load()
      if (turn === latest.current) setState({ data, loaded: load })
    } catch (error) {
      if (turn === latest.current) {
        setState((now) => ({ ...now, error: messageOf(error), loaded: load }))
      }
    }
  }, [load])

  useEffect(() => {
    void reload()
    if (!repeat) return
    const timer = setInterval(() => void reload(), repeat)
    return () => clearInterval(timer)
  }, [reload, repeat])

  return { data: state.data, error: state.error, isLoading: state.loaded !== load, reload }
}
