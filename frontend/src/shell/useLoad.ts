import { useCallback, useEffect, useRef, useState } from 'react'

/** Loads one thing for a page. `fetcher` must be stable between renders; a new one, such as after a filter, loads again. */
export function useLoad<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  /** The fetcher that was answered last. */
  const [answered, setAnswered] = useState<() => Promise<T>>()
  const wanted = useRef(fetcher)

  const reload = useCallback(() => {
    // A slow answer to an older filter must not replace the newer one.
    const whenWanted = (show: () => void) => {
      if (wanted.current !== fetcher) return
      show()
      setAnswered(() => fetcher)
    }
    return fetcher().then(
      (result) =>
        whenWanted(() => {
          setData(result)
          setError(undefined)
        }),
      (reason: Error) => whenWanted(() => setError(reason.message))
    )
  }, [fetcher])
  useEffect(() => {
    wanted.current = fetcher
    void reload()
  }, [fetcher, reload])

  /** True while the page still shows the data of the filter before. */
  const isUpdating = data !== undefined && answered !== fetcher
  return { data, setData, error, reload, isUpdating }
}
