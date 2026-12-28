import { useRef } from 'react'
import { useAction } from '../look'

/** `useAction`, but a second call while one is on its way does nothing, also before the button has turned off. */
export function useSingleAction() {
  const { run, busy, error } = useAction()
  const running = useRef(false)
  const runOne = async (action: () => Promise<unknown>) => {
    if (running.current) return false
    running.current = true
    try {
      return await run(action)
    } finally {
      running.current = false
    }
  }
  return { run: runOne, busy, error }
}
