import { useCallback, useEffect, useState } from 'react'
import { healthSchema, type Health } from '../contracts/health'
import type { createApiClient } from '../contracts/http'

export function useHealth(api: ReturnType<typeof createApiClient>) {
  const [health, setHealth] = useState<Health>()
  const [error, setError] = useState<string>()

  const check = useCallback(
    () =>
      api('/health', healthSchema).then(
        (result) => {
          setHealth(result)
          setError(undefined)
        },
        (reason: Error) => setError(reason.message)
      ),
    [api]
  )
  useEffect(() => {
    check()
  }, [check])

  return { health, error, check }
}
