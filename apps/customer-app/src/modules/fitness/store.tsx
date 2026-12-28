import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Keyboard } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { z } from 'zod'
import { activitySchema, bookingSchema, membershipSchema } from '@shared/contracts/fitness'
import type { ActivityId, Category } from '@shared/contracts/fitness'
import { packageSchema } from '@shared/contracts/fitness/services'
import type { ServiceId } from '@shared/contracts/fitness/services'
import { api } from '../../api'
import type { User } from '../../auth'
import { TAB_SPACE } from '../../kit/look'
import { usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { readSaved, storage } from '../../storage'

export type Route =
  | { name: 'bookings' | 'memberships' | 'gyms' | 'map' | 'activities' | 'trainers' | 'courts' | 'batches' | 'progress' }
  | { name: 'offers'; service?: ServiceId }
  | { name: 'choose'; venueId: string; service: ServiceId; offer?: { id: string; isHome: boolean; name: string }; packageId?: string }
  | { name: 'slots'; id: string; offer?: { id: string; isHome: boolean; name: string } | undefined; packageId?: string | undefined; moving?: string }
  | { name: 'classes'; id?: Category }
  | { name: 'venue' | 'booking' | 'membership' | 'package' | 'receipt'; id: string }
const HEARTS = 'fitness:saved'
const tabPages: Route['name'][] = ['classes', 'bookings', 'memberships']

export type Props = {
  user: User
  onClose: () => void
  /** Opens the location page of the app. */
  onLocation: (event: GestureResponderEvent) => void
  onNotifications: (event: GestureResponderEvent) => void
}

const activitiesSchema = z.array(activitySchema)
const bookingsSchema = z.array(bookingSchema)
const membershipsSchema = z.array(membershipSchema)
const packagesSchema = z.array(packageSchema)
const fetchPackages = () => api('/fitness/packages', packagesSchema)
const fetchActivities = () => api('/fitness/activities', activitiesSchema)
const fetchBookings = () => api('/fitness/bookings', bookingsSchema)
const fetchMemberships = () => api('/fitness/memberships', membershipsSchema)

/** The open pages, and what the customer has booked and bought. */
function useFitnessState({ user, onClose, onLocation, onNotifications }: Props) {
  const pages = usePages<Route>()
  // Asked again every half minute: a place from the waitlist is offered for a short time, and no push tells of it yet.
  const bookings = useLoad(fetchBookings, 30_000, 'fitness:bookings')
  const memberships = useLoad(fetchMemberships, 60_000, 'fitness:memberships')
  const packages = useLoad(fetchPackages, 60_000, 'fitness:packages')
  const activities = useLoad(fetchActivities, 0, 'fitness:activities')
  // The hearts are kept on this phone only.
  const [saved, setSaved] = useState<readonly string[]>([])
  useEffect(() => {
    void readSaved<string[]>(HEARTS).then((found) => setSaved(found ?? [])).catch(() => {})
  }, [])
  const top = pages.pages.at(-1)
  const tab = top === undefined ? 'home' : pages.pages.length === 1 && tabPages.includes(top.name) ? top.name : ''
  return {
    ...pages,
    activities: activities.data ?? [],
    picture: (id: ActivityId) => activities.data?.find((one) => one.id === id),
    saved,
    toggleSaved: (id: string) => {
      const next = saved.includes(id) ? saved.filter((one) => one !== id) : [...saved, id]
      setSaved(next)
      void storage.setItem(HEARTS, JSON.stringify(next)).catch(() => {})
    },
    onLocation,
    onNotifications,
    bookings,
    memberships,
    packages,
    tab,
    /** The room the bar takes at the bottom of the screen. 0 when it is hidden. */
    tabSpace: tab ? TAB_SPACE : 0,
    user,
    place: user.place,
    /** After something was booked, paid or changed. */
    refresh: () => void Promise.all([bookings.reload(), memberships.reload(), packages.reload()]),
    onClose: () => {
      Keyboard.dismiss()
      onClose()
    },
  }
}

const FitnessContext = createContext<ReturnType<typeof useFitnessState> | undefined>(undefined)

export function FitnessProvider({ children, ...props }: Props & { children: ReactNode }) {
  return <FitnessContext value={useFitnessState(props)}>{children}</FitnessContext>
}

export function useFitness() {
  const fitness = useContext(FitnessContext)
  if (!fitness) throw new Error('useFitness is used outside the fitness module.')
  return fitness
}
