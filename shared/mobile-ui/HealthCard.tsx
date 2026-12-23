import type { createApiClient } from '../contracts/http'
import { useHealth } from '../mobile-core/useHealth'
import { Button, Card, Text } from './index'

/** Proves that an app, the shared code and the API work together. */
export function HealthCard({ api }: { api: ReturnType<typeof createApiClient> }) {
  const { health, error, check } = useHealth(api)

  return (
    <Card title="Server status">
      {error !== undefined ? (
        <Text tone="danger">Could not reach the API: {error}</Text>
      ) : health ? (
        <Text tone={health.status === 'ok' ? 'success' : 'danger'}>
          Database {health.services.database}, Redis {health.services.redis}
        </Text>
      ) : (
        <Text tone="muted">Checking…</Text>
      )}
      <Button label="Check again" onPress={check} />
    </Card>
  )
}
