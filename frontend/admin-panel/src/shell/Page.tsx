import type { ReactNode } from 'react'
import { Button, Card, Text } from '@shared/web-ui'

export function Page({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <Text tone="muted">{description}</Text>}
      </header>
      {children}
    </div>
  )
}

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

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-sm text-text-muted">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  )
}

export function ComingSoon({ title }: { title: string }) {
  return (
    <Page title={title}>
      <Card title="Coming soon">
        <Text tone="muted">This page will open once its backend is built.</Text>
      </Card>
    </Page>
  )
}
