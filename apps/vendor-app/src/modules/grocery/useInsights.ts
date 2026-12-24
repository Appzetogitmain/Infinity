import { useCallback } from 'react'
import { storeInsightsSchema } from '@shared/contracts/grocery/partner'
import { api } from '../../api'
import { useNow } from '../../ui'
import { useLive } from './live'
import { rangeOf } from './model'
import type { Period } from './model'

/**
 * The numbers of one store for a period that ends today. They are loaded again every minute, and the days move
 * on by themselves when the page stays open over midnight.
 */
export function useInsights(storeId: string, period: Period) {
  const { from, to } = rangeOf(period, useNow(60_000))
  const path = `/grocery/partner/stores/${storeId}/insights?from=${from}&to=${to}`
  const load = useCallback(() => api(path, storeInsightsSchema), [path])
  const { data, error, isLoading, reload } = useLive(load, 60_000)
  // The numbers of the period before are not shown under the name of the new one.
  const fresh = data && data.from === from && data.to === to ? data : undefined
  // While another period loads, the error of the one before is not shown either.
  return { data: fresh, error: isLoading ? undefined : error, reload }
}
