import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { appointmentSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { takeReject } from '../../requestCard'
import { readSaved, storage } from '../../storage'
import { useLoad } from '../../useLoad'

const KEY = 'healthcareSeen'
const KEEP = 100
const HOURS = 12 * 3_600_000
const appointmentList = z.array(appointmentSchema)

/** Which confirmed bookings the owner has seen, kept on the phone. Those from before `since` are never shown as new. */
type Seen = { since: number; ids: string[] }

/**
 * New bookings of all clinics of the owner, asked every few seconds while the app is open. `next` is the one to show.
 * A request that was put away stays on the home page and rings again when the app is opened anew.
 */
export function useIncoming(isOn: boolean) {
  const [seen, setSeen] = useState<Seen>()
  const [quiet, setQuiet] = useState<readonly string[]>([])
  /** "Reject" was tapped on the card over other apps: that booking is asked for its reason. */
  const [rejecting, setRejecting] = useState<string>()
  const since = seen?.since

  useEffect(() => {
    void readSaved<Seen>(KEY).catch(() => undefined).then((saved) => {
      if (saved?.since) return setSeen(saved)
      const first = { ids: [], since: Date.now() }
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
    return api(`/healthcare/partner/incoming?since=${new Date(Math.max(since, Date.now() - HOURS)).toISOString()}`, appointmentList)
  }, [isOn, since])
  const { data = [], reload, change } = useLoad(load, 5000)

  /** Closed, a request rings again when the app is opened anew. A confirmed one never again on this phone. */
  const putAway = ({ id, status }: AppointmentDto) => {
    setQuiet((now) => [...now, id])
    setRejecting(undefined)
    if (status !== 'confirmed' || !seen) return
    const next = { ...seen, ids: [...seen.ids, id].slice(-KEEP) }
    setSeen(next)
    void storage.setItem(KEY, JSON.stringify(next)).catch(() => undefined)
  }
  /** It was answered: it leaves the list before the server is asked again. */
  const remove = (one: AppointmentDto) => {
    putAway(one)
    change((now) => now.filter(({ id }) => id !== one.id))
    void reload()
  }

  const fresh = data.filter(({ id }) => id === rejecting || (!quiet.includes(id) && !seen?.ids.includes(id)))
  const next = fresh.find(({ id }) => id === rejecting) ?? fresh[0]
  return { asked: data.filter(({ status }) => status === 'requested'), fresh, isRejecting: next !== undefined && next.id === rejecting, next, putAway, reload, remove }
}
