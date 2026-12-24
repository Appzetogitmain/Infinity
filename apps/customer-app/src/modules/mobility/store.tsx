import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Keyboard } from 'react-native'
import { taxiConfigSchema } from '@shared/contracts/mobility'
import type { Place } from '@shared/contracts/mobility'
import type { User } from '../../auth'
import { api } from '../../api'
import { readSaved, storage } from '../../storage'
import { recentPlaces } from './model'
import type { Service } from './model'
import { useLoad } from './useLoad'

export type SavedPlace = Place & { label: string }
type Saved = { places: SavedPlace[]; recent: Place[] }

export type Route =
  | { name: 'book'; service: Service; drop?: Place }
  | { name: 'ride' | 'chat' | 'rental' | 'ticket'; id: string }
  | { name: 'trips' | 'rent' | 'wallet' | 'safety' | 'help' | 'invite' }

const KEY = 'mobility'
const empty: Saved = { places: [], recent: [] }
/** Sent with a booking, so tapping twice or trying again never books twice. */
export const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

const fetchConfig = () => api('/mobility/config', taxiConfigSchema)

/** The open pages, the places kept on this phone, and what the server says about reasons and offers. */
function useTaxiState(user: User, onClose: () => void) {
  const [saved, setSaved] = useState<Saved>()
  const [pages, setPages] = useState<Route[]>([])
  const { data: config } = useLoad(fetchConfig)

  useEffect(() => {
    void readSaved<Saved>(KEY)
      .catch(() => undefined)
      .then((found) => setSaved(found ?? empty))
  }, [])
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const update = useCallback((change: (now: Saved) => Saved) => setSaved((now) => now && change(now)), [])
  const actions = useMemo(() => {
    // Closes the keyboard too: Android would give it to a field of the page that shows next.
    const show = (change: (now: Route[]) => Route[]) => {
      Keyboard.dismiss()
      setPages(change)
    }
    return {
      open: (page: Route) => show((now) => [...now, page]),
      back: () => show((now) => now.slice(0, -1)),
      /** Shows this page with only the first page behind it. */
      reset: (page: Route) => show(() => [page]),
      remember: (place: Place) => update((now) => ({ ...now, recent: recentPlaces([place, ...now.recent]) })),
      savePlace: (place: SavedPlace) =>
        update((now) => ({ ...now, places: [place, ...now.places.filter(({ label }) => label !== place.label)] })),
      removePlace: (label: string) =>
        update((now) => ({ ...now, places: now.places.filter((place) => place.label !== label) })),
    }
  }, [update])

  const close = useCallback(() => {
    Keyboard.dismiss()
    onClose()
  }, [onClose])
  return { ...actions, config, onClose: close, pages, places: saved?.places ?? [], recent: saved?.recent ?? [], user }
}

const TaxiContext = createContext<ReturnType<typeof useTaxiState> | undefined>(undefined)

export function TaxiProvider({ user, onClose, children }: { user: User; onClose: () => void; children: ReactNode }) {
  return <TaxiContext value={useTaxiState(user, onClose)}>{children}</TaxiContext>
}

export function useTaxi() {
  const taxi = useContext(TaxiContext)
  if (!taxi) throw new Error('useTaxi is used outside the ride module.')
  return taxi
}
