import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'

/** The reason of a wrong field says more than "correct the fields". */
export function messageOf(error: unknown) {
  const reason = error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined
  return reason ?? (error instanceof Error ? error.message : 'Something went wrong. Please try again.')
}

/** Runs something the driver asked for, once at a time, and keeps the reason when it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false) // `busy` shows only after the next render, too late for a second tap
  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])
  return { busy, error, run }
}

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
