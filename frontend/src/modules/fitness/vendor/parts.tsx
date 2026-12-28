import { useCallback, type ReactNode } from 'react'
import type { z } from 'zod'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { vendorApi } from '../../../vendor/session'

export { AskWindow, List, rupees, StatusPill, Two } from '../admin/parts'

export type VenueProps = { venue: OwnedVenueDto }
type Options = Parameters<typeof vendorApi>[2]

/** The API of one venue, such as `api('/plans', schema)`. Stable between renders. */
export function useVenueApi({ id }: OwnedVenueDto) {
  return useCallback(<T extends z.ZodType>(path: string, schema: T, options?: Options) => vendorApi(`/fitness/partner/venues/${id}${path}`, schema, options), [id])
}

/** A label and its value on one line. */
export const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
    <span className="text-slate-500">{label}</span>
    <span className="text-right font-semibold text-slate-900">{children}</span>
  </div>
)
export const Lines = ({ children }: { children: ReactNode }) => <div className="divide-y divide-slate-100">{children}</div>

/** Shows what was wrong with a form: each field that the contract refused, in words. */
export const problemsOf = (error: z.ZodError | undefined) => error && [...new Set(error.issues.map(({ message }) => message))].join(' ')
