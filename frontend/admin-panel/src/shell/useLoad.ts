import { useCallback, useEffect, useState } from 'react'

/** Loads one thing for a page. `fetcher` must be stable between renders. */
export function useLoad<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()

  const reload = useCallback(
    () =>
      fetcher().then(
        (result) => {
          setData(result)
          setError(undefined)
        },
        (reason: Error) => setError(reason.message)
      ),
    [fetcher]
  )
  useEffect(() => void reload(), [reload])

  return { data, setData, error, reload }
}
