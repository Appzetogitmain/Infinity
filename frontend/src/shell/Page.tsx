import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Button, Card, Text } from '@shared/web-ui'

/** The loading and error states of a page. */
export function LoadState<T>({
  data,
  error,
  reload,
  isUpdating = false,
  children,
}: {
  data: T | undefined
  error: string | undefined
  reload: () => void
  /** The data of an older filter is on the page while the new one loads. */
  isUpdating?: boolean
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
      {data === undefined && !error && (
        <div role="status" className="rounded-2xl border border-slate-200 bg-white px-6 py-20 text-center shadow-sm">
          <LoaderCircle className="mx-auto size-8 animate-spin text-blue-600" />
          <p className="mt-2 text-sm text-slate-500">Loading...</p>
        </div>
      )}
      {data !== undefined && isUpdating && (
        <div role="status" className="pointer-events-none fixed inset-x-0 top-24 z-40 flex justify-center">
          <span className="flex items-center gap-3 rounded-full bg-white px-4 py-2 text-sm text-neutral-700 shadow-lg ring-1 ring-neutral-200">
            <span className="size-3 animate-ping rounded-full bg-neutral-800/70" /> Updating...
          </span>
        </div>
      )}
      {data !== undefined && children(data)}
    </>
  )
}
