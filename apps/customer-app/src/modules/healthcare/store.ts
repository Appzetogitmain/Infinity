import { createContext, useContext } from 'react'
import type { DoctorDto } from '@shared/contracts/healthcare'
import type { User } from '../../auth'

export type Route =
  | { name: 'doctor'; id: string }
  | { name: 'place'; id: string }
  | { name: 'book'; doctor: DoctorDto; startAt: string }
  /** `problem`: why the payment right after booking did not work. */
  | { name: 'appointment'; id: string; problem?: string | undefined }
  | { name: 'appointments' }

export type Healthcare = {
  user: User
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
