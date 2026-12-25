import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Keyboard } from 'react-native'
import type { Address } from '@shared/contracts/addresses'
import { taxiConfigSchema } from '@shared/contracts/mobility'
import type { Place, VehicleKind } from '@shared/contracts/mobility'
import type { User } from '../../auth'
import { api } from '../../api'
import { readSaved, storage } from '../../storage'
import { recentPlaces } from './model'
import { useLoad } from './useLoad'

export type SavedPlace = Place & { label: string }
type Saved = {
  places: SavedPlace[]
  recent: Place[]
  /** Rides whose customer wants to pay them from the balance. */
  fromBalance?: string[]
}

/** A ride to book again, or the vehicle someone tapped. */
export type RideStart = { drop?: Place; stops?: Place[]; vehicleTypeId?: string; kind?: VehicleKind }
export type Route =
  | ({ name: 'book' } & RideStart)
  | { name: 'ride' | 'chat' | 'rental' | 'ticket'; id: string }
  | { name: 'askHelp'; rideId?: string }
  | {
      name: 'services' | 'parcel' | 'outstation' | 'trips' | 'rent' | 'askRental' | 'wallet' | 'safety' | 'help' | 'invite'
    }

const KEY = 'mobility'
const ADDRESSES = 'addresses' // kept by the app for all modules
const empty: Saved = { places: [], recent: [] }
const MESSAGE_MS = 3_500
/** Sent with a booking, so tapping twice or trying again never books twice. */
export const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/** The addresses of the app, as places to go to. This module only reads them. */
async function readAddresses(): Promise<SavedPlace[]> {
  const found = await readSaved<{ addresses?: Address[] }>(ADDRESSES).catch(() => undefined)
  return (found?.addresses ?? []).map(({ label, line, city, location }) => ({ ...location, address: `${line}, ${city}`, label: label || 'Saved' }))
}

const fetchConfig = () => api('/mobility/config', taxiConfigSchema)

/** The open pages, the places kept on this phone, and what the server says about reasons and offers. */
function useTaxiState(user: User, onClose: () => void) {
  const [saved, setSaved] = useState<Saved>()
  const [pages, setPages] = useState<Route[]>([])
  const [addresses, setAddresses] = useState<SavedPlace[]>([])
  const [message, setMessage] = useState<{ text: string; isGood: boolean }>()
  const { data: config } = useLoad(fetchConfig)

  useEffect(() => {
    void readSaved<Saved>(KEY)
      .catch(() => undefined)
      .then((found) => setSaved(found ?? empty))
    void readAddresses().then(setAddresses)
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), MESSAGE_MS)
    return () => clearTimeout(timer)
  }, [message])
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
      /** Shows a short text at the top of every page. */
      say: (text: string, isGood = true) => setMessage({ isGood, text }),
      payFromBalance: (id: string) => update((now) => ({ ...now, fromBalance: [id, ...(now.fromBalance ?? [])].slice(0, 20) })),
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
  const own = saved?.places ?? []
  return {
    ...actions,
    config,
    fromBalance: saved?.fromBalance ?? [],
    message,
    onClose: close,
    pages,
    /** Kept in this module, so they can be removed here. */
    ownPlaces: own,
    places: [...own, ...addresses.filter(({ address }) => !own.some((place) => place.address === address))],
    recent: saved?.recent ?? [],
    user,
  }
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
