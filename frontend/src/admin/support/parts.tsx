import { useState } from 'react'
import type { z } from 'zod'
import { ApiRequestError } from '@shared/contracts/http'
import type { SupportPriority, SupportStatus } from '@shared/contracts/support'
import { adminSession } from '../../shell/session'

/** The support routes are core routes, so they are under /admin/support and not under a module. */
export const api = <T extends z.ZodType>(
  path: string,
  schema: T,
  options?: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown }
) => adminSession.request(`/support${path}`, schema, options)

export const control =
  'h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-normal outline-none focus:border-neutral-500 disabled:bg-neutral-100'
export const button =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white disabled:opacity-50'
export const smallButton =
  'rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-50'

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
/** "in_progress" → "In progress" */
export const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ')

/** Runs one change at a time and keeps its error for the page to show. */
export function useAction() {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
      return true
    } catch (reason) {
      const fields = reason instanceof ApiRequestError ? Object.values(reason.fieldErrors ?? {}) : []
      setError(fields.join(' ') || (reason as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, error }
}

const tones: Record<SupportStatus | SupportPriority, string> = {
  open: 'bg-amber-50 text-amber-800',
  in_progress: 'bg-neutral-200 text-neutral-800',
  resolved: 'bg-emerald-50 text-emerald-700',
  closed: 'bg-neutral-100 text-neutral-500',
  high: 'bg-red-50 text-red-700',
  normal: 'bg-neutral-100 text-neutral-600',
  low: 'bg-neutral-100 text-neutral-400',
}

export const Badge = ({ value }: { value: SupportStatus | SupportPriority }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tones[value]}`}>{words(value)}</span>
)
