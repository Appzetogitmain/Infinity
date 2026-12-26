import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import { Keyboard } from 'react-native'
import { z } from 'zod'
import { bookingSchema, membershipSchema } from '@shared/contracts/fitness'
import { api } from '../../api'
import type { User } from '../../auth'
import { TAB_SPACE } from '../../kit/look'
import { usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'

export type Route = { name: 'classes' | 'bookings' | 'memberships' } | { name: 'venue' | 'booking' | 'membership'; id: string }
const tabPages: Route['name'][] = ['classes', 'bookings', 'memberships']

const bookingsSchema = z.array(bookingSchema)
const membershipsSchema = z.array(membershipSchema)
const fetchBookings = () => api('/fitness/bookings', bookingsSchema)
const fetchMemberships = () => api('/fitness/memberships', membershipsSchema)

/** The open pages, and what the customer has booked and bought. */
function useFitnessState(user: User, onClose: () => void) {
  const pages = usePages<Route>()
  // Asked again every half minute: a place from the waitlist is offered for a short time, and no push tells of it yet.
  const bookings = useLoad(fetchBookings, 30_000, 'fitness:bookings')
  const memberships = useLoad(fetchMemberships, 60_000, 'fitness:memberships')
  const top = pages.pages.at(-1)
  const tab = top === undefined ? 'home' : pages.pages.length === 1 && tabPages.includes(top.name) ? top.name : ''
  return {
    ...pages,
    bookings,
    memberships,
    tab,
    /** The room the bar takes at the bottom of the screen. 0 when it is hidden. */
    tabSpace: tab ? TAB_SPACE : 0,
    user,
    place: user.place,
    /** After something was booked, paid or changed. */
    refresh: () => void Promise.all([bookings.reload(), memberships.reload()]),
    onClose: () => {
      Keyboard.dismiss()
      onClose()
    },
  }
}

const FitnessContext = createContext<ReturnType<typeof useFitnessState> | undefined>(undefined)

export function FitnessProvider({ user, onClose, children }: { user: User; onClose: () => void; children: ReactNode }) {
  return <FitnessContext value={useFitnessState(user, onClose)}>{children}</FitnessContext>
}

export function useFitness() {
  const fitness = useContext(FitnessContext)
  if (!fitness) throw new Error('useFitness is used outside the fitness module.')
  return fitness
}
