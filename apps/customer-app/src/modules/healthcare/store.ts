import { createContext, useContext } from 'react'
import type { AppointmentDto, DoctorDto, Features, OfferDto, OnlineMode } from '@shared/contracts/healthcare'
import type { User } from '../../auth'
import type { AddressBook } from '../../kit/addressBook'

/** What is booked: a doctor, or care at home or a check-up. */
export type Item = { mode: 'clinic' | OnlineMode; doctor: DoctorDto } | { mode: 'home' | 'checkup'; offer: OfferDto }

export type Route =
  /** `online`: opened from the list of online doctors. */
  | { name: 'doctor'; id: string; online?: boolean }
  | { name: 'offer'; id: string }
  | { name: 'place'; id: string }
  | { name: 'book'; item: Item; startAt: string }
  | { name: 'addresses' }
  | { name: 'newAddress' }
  /** `problem`: why the payment right after booking did not work. */
  | { name: 'appointment'; id: string; problem?: string | undefined }
  | { name: 'appointments' }
  | { name: 'call'; appointment: AppointmentDto }
  | { name: 'chat'; appointment: AppointmentDto }
  | { name: 'ambulances' }
  /** With an appointment: to share records with its clinic. */
  | { name: 'records'; appointment?: AppointmentDto }

export type Healthcare = {
  user: User
  /** What the server offers. Everything is off until it answers. */
  features: Features
  /** Undefined until the addresses are read from the phone. */
  book: AddressBook | undefined
  open: (page: Route) => void
  back: () => void
  /** Shows this page with only the first page of the module behind it. */
  reset: (page: Route) => void
  onClose: () => void
}
export const HealthcareContext = createContext<Healthcare | undefined>(undefined)
export function useHealthcare() {
  const healthcare = useContext(HealthcareContext)
  if (!healthcare) throw new Error('useHealthcare is used outside the healthcare module.')
  return healthcare
}
