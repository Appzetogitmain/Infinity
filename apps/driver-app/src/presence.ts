/**
 * Says to the server whether the driver is online. Every position also says "online", so one that is still on
 * its way when the driver goes offline would switch the driver on again. "Offline" therefore stops new positions
 * and waits for the last one, and is always the last word.
 */
export function createPresence<Place, Answer>(
  locate: () => Promise<Place>,
  send: (isOnline: boolean, place?: Place) => Promise<Answer>
) {
  let isOff = false
  const onTheWay = new Set<Promise<Answer>>()
  return {
    /** The driver wants to be online. */
    start() {
      isOff = false
    },
    /** Sends where the driver is now. Nothing is sent, and nothing comes back, once the driver goes offline. */
    async share(): Promise<Answer | undefined> {
      if (isOff) return undefined
      const place = await locate()
      if (isOff) return undefined
      const sent = send(true, place)
      onTheWay.add(sent)
      try {
        const answer = await sent
        return isOff ? undefined : answer
      } finally {
        onTheWay.delete(sent)
      }
    },
    /** Goes offline. `others` also send positions; they have to have stopped. Stays online when the server is not reached. */
    async stop(others: () => Promise<unknown>): Promise<Answer> {
      isOff = true
      try {
        await Promise.allSettled([others(), ...onTheWay])
        return await send(false)
      } catch (error) {
        isOff = false
        throw error
      }
    },
  }
}
