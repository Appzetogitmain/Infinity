import { useCallback, useEffect, useState } from 'react'
import type { createApiClient } from '../contracts/http'
import { healthSchema, type Health } from '../contracts/health'
import { Button, Card, Text } from './index'

/** Proves that a panel, the shared code and the API work together. */
export function HealthCard({ api }: { api: ReturnType<typeof createApiClient> }) {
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
  useEffect(() => void check(), [check])

  return (
    <Card title="Server status">
      {error ? (
        <Text tone="danger">Could not reach the API: {error}</Text>
      ) : health ? (
        <Text tone={health.status === 'ok' ? 'success' : 'danger'}>
          Database {health.services.database}, Redis {health.services.redis}
        </Text>
      ) : (
        <Text tone="muted">Checking…</Text>
      )}
      <Button variant="secondary" onClick={() => void check()}>
        Check again
      </Button>
    </Card>
  )
}
