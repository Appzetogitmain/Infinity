import { createContext, useContext } from 'react'
import type { TaxiConfig } from '@shared/contracts/mobility'
import type { Duty } from '../../useDuty'

/** Pages that open over the tabs. */
export type Route =
  | { name: 'chat'; id: string }
  | { name: 'trip'; id: string }
  | { name: 'help'; rideId?: string }
  | { name: 'ticket'; id: string }
  | { name: 'safety' }
  | { name: 'invite' }

type Taxi = {
  /** Reasons, topics and the emergency number. Undefined while they load. */
  config: TaxiConfig | undefined
  duty: Duty
  phone: string
  open: (route: Route) => void
  back: () => void
}
const Context = createContext<Taxi | null>(null)
export const TaxiProvider = Context.Provider

export function useTaxi() {
  const taxi = useContext(Context)
  if (!taxi) throw new Error('useTaxi needs a TaxiProvider')
  return taxi
}
