import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'
import type { AppointmentDto, SaleDto } from '@shared/contracts/beauty'
import { api } from '../../api'
import { takeReject } from '../../requestCard'
import { readSaved, storage } from '../../storage'
import { useLoad } from '../../useLoad'
import { saleList, visitList } from './data'
import { askKey } from './model'

const KEY = 'beautySeen'
const KEEP = 100
const HOURS = 12 * 3_600_000

/** Which confirmed bookings and accepted orders the owner has seen, kept on the phone. Those from before `since` are never shown as new. */
type Seen = { since: number; keys: string[] }

/**
 * New bookings of all salons of the owner, asked every few seconds while the app is open. `next` is the one to show.
 * A request that was put away stays on the home page and rings again when the app is opened anew.
 */
export function useIncoming(isOn: boolean) {
  const [seen, setSeen] = useState<Seen>()
  const [quiet, setQuiet] = useState<readonly string[]>([])
  /** "Reject" was tapped on the card over other apps: that visit is asked for its reason. */
  const [rejecting, setRejecting] = useState<string>()
  const since = seen?.since

  useEffect(() => {
    void readSaved<Seen>(KEY).catch(() => undefined).then((saved) => {
      if (saved?.since) return setSeen(saved)
      const first = { keys: [], since: Date.now() }
      setSeen(first)
      void storage.setItem(KEY, JSON.stringify(first)).catch(() => undefined)
    })
  }, [])

  useEffect(() => {
    const look = () => void takeReject().then((id) => id && setRejecting(id), () => undefined)
    look()
    const listener = AppState.addEventListener('change', (state) => state === 'active' && look())
    return () => listener.remove()
  }, [])

  const load = useCallback(async () => {
    if (!isOn || since === undefined) return []
    const from = new Date(Math.max(since, Date.now() - HOURS)).toISOString()
    return api(`/beauty/partner/incoming?since=${from}`, visitList)
  }, [isOn, since])
  const { data = [], error, reload, change } = useLoad(load, 5000)
  const loadOrders = useCallback(async () => {
    if (!isOn || since === undefined) return []
    return api(`/beauty/partner/incoming/orders?since=${new Date(Math.max(since, Date.now() - HOURS)).toISOString()}`, saleList)
  }, [isOn, since])
  const orders = useLoad(loadOrders, 5000)

  const keep = (key: string) => {
    if (!seen) return
    const next = { ...seen, keys: [...seen.keys, key].slice(-KEEP) }
    setSeen(next)
    void storage.setItem(KEY, JSON.stringify(next)).catch(() => undefined)
  }
  const putAway = (visit: AppointmentDto) => {
    const key = askKey(visit)
    setQuiet((now) => [...now, key])
    setRejecting(undefined)
    if (visit.status === 'confirmed') keep(key)
  }
  /** Closed, it rings again when the app is opened anew. Answered, never again on this phone. */
  const putAwayOrder = ({ id }: SaleDto, isAnswered: boolean) => {
    setQuiet((now) => [...now, id])
    if (isAnswered) keep(id)
  }
  /** It was answered: it leaves every list before the server is asked again. */
  const remove = (visit: AppointmentDto) => {
    putAway(visit)
    change((now) => now.filter(({ id }) => id !== visit.id))
    void reload()
  }

  const fresh = data.filter((visit) => visit.id === rejecting || (!quiet.includes(askKey(visit)) && !seen?.keys.includes(askKey(visit))))
  const next = fresh.find(({ id }) => id === rejecting) ?? fresh[0]
  const freshOrders = (orders.data ?? []).filter(({ id }) => !quiet.includes(id) && !seen?.keys.includes(id))
  return { asked: data.filter(({ status }) => status !== 'confirmed'), error: error ?? orders.error, fresh, freshOrders, isRejecting: next !== undefined && next.id === rejecting, next, putAway, putAwayOrder, reload, reloadOrders: orders.reload, remove }
}
