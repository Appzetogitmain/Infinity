type Socket = { connected: boolean; on: (event: string, listener: (data: unknown) => void) => Socket; off: () => Socket; emit: () => Socket; disconnect: () => Socket }

/** Infinity has no socket: the pages ask again instead (see onBookingChange in bridge.ts). Nothing ever arrives here. */
export const io = () => {
  const socket: Socket = { connected: false, on: () => socket, off: () => socket, emit: () => socket, disconnect: () => socket }
  return socket
}
