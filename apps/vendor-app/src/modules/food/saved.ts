import { useCallback, useEffect, useRef, useState } from 'react'
import { readSaved, storage } from '../../storage'

/**
 * A choice kept on this phone under `key`, such as which restaurant is open. It starts as `initial` and takes
 * the saved value once that is read, unless the owner has chosen in the meantime. Logging out clears it.
 */
export function useSaved<T>(key: string, initial: T) {
  const [value, setValue] = useState(initial)
  const isChosen = useRef(false)
  useEffect(() => {
    let isCurrent = true
    readSaved<T>(key).then(
      (saved) => {
        if (isCurrent && !isChosen.current && saved !== undefined) setValue(saved)
      },
      () => {} // nothing usable was saved: the start value stays
    )
    return () => {
      isCurrent = false
    }
  }, [key])
  const save = useCallback(
    (next: T) => {
      isChosen.current = true
      setValue(next)
      void storage.setItem(key, JSON.stringify(next)).catch(() => {})
    },
    [key]
  )
  return [value, save] as const
}
