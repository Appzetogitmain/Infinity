import type { ReactNode } from 'react'
import { Button, Card, Text } from '@shared/web-ui'

/** The loading and error states of a page. */
export function LoadState<T>({
  data,
  error,
  reload,
  children,
}: {
  data: T | undefined
  error: string | undefined
  reload: () => void
  children: (data: T) => ReactNode
}) {
  return (
    <>
      {error && (
        <Card title="Something went wrong">
          <Text tone="danger">{error}</Text>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </Card>
      )}
      {data !== undefined ? children(data) : !error && <Text tone="muted">Loading…</Text>}
    </>
  )
}
