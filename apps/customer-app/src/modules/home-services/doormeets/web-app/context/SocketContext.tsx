import { createContext, useContext, useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { onBookingChange } from '../../bridge'

type Listener = (data: unknown) => void
type Socket = { connected: boolean; on: (event: string, listener: Listener) => void; off: (event: string, listener?: Listener) => void; emit: () => void }
const SocketContext = createContext<Socket | null>(null)

/** The pages wait for messages of a socket. Here they come when a booking was seen to have changed. */
export function SocketProvider({ children }: { children: ReactNode }) {
  const socket = useMemo(() => {
    const listeners = new Map<string, Set<Listener>>()
    return {
      connected: true,
      on: (event: string, listener: Listener) => void listeners.set(event, (listeners.get(event) ?? new Set()).add(listener)),
      off: (event: string, listener?: Listener) => void (listener ? listeners.get(event)?.delete(listener) : listeners.delete(event)),
      emit: () => {},
      tell: (event: string, data: unknown) => listeners.get(event)?.forEach((listener) => listener(data)),
    }
  }, [])
  useEffect(
    () =>
      onBookingChange((booking) => {
        for (const event of ['booking_updated', 'notification']) socket.tell(event, { bookingId: booking._id, relatedId: booking._id, status: booking.status })
        if (booking.status === 'confirmed') socket.tell('booking_accepted', { bookingId: booking._id })
        const at = booking.location as { latitude: number; longitude: number } | null
        if (at) socket.tell('live_location_update', { bookingId: booking._id, lat: at.latitude, lng: at.longitude })
      }),
    [socket]
  )
  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
}
export const useSocket = () => useContext(SocketContext)
