import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { messageOf } from '../../useLoad'

/**
 * Loads data, and again every `every` milliseconds. Unlike `useLoad` it stops while the app is in the background
 * and loads at once when it comes back. `load` must be stable (useCallback). With `off` nothing is loaded.
 */
export function useLive<T>(load: () => Promise<T>, every = 0, off = false) {
  const [state, setState] = useState<{ data?: T; error?: string; loaded?: () => Promise<T> }>({})
  const latest = useRef(0)
  const running = useRef(0)

  const reload = useCallback(async () => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    running.current++
    try {
      const data = await load()
      if (turn === latest.current) setState({ data, loaded: load })
    } catch (error) {
      if (turn === latest.current) setState((now) => ({ ...now, error: messageOf(error), loaded: load }))
    } finally {
      running.current--
    }
  }, [load])

  useEffect(() => {
    if (off) return
    let timer: ReturnType<typeof setInterval> | undefined
    const stop = () => {
      clearInterval(timer)
      timer = undefined
    }
    const start = () => {
      stop()
      void reload()
      // A slow answer is waited for, not asked for again.
      if (every) {
        timer = setInterval(() => {
          if (!running.current) void reload()
        }, every)
      }
    }
    if (AppState.currentState !== 'background') start()
    const listener = AppState.addEventListener('change', (next) => (next === 'active' ? start() : stop()))
    return () => {
      stop()
      listener.remove()
    }
  }, [reload, every, off])

  return { data: state.data, error: state.error, isLoading: state.loaded !== load, reload }
}

/**
 * Changes that are shown before the server has answered. `apply` lays them over a loaded list;
 * `drop` takes one back, which is also the rollback when the server refuses.
 */
export function usePatches<T extends { id: string }>() {
  const [patches, setPatches] = useState<Record<string, T>>({})
  const put = useCallback((item: T) => setPatches((now) => ({ ...now, [item.id]: item })), [])
  const drop = useCallback(
    (id: string) => setPatches((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id))),
    []
  )
  const apply = useCallback((list: readonly T[]) => list.map((item) => patches[item.id] ?? item), [patches])
  return { patches, put, drop, apply }
}
