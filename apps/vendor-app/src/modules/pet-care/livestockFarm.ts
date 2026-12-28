/* What a vet needs at a farm without network. Nothing here touches the phone or the server, so it can be tested. */

export type FarmStep = 'arrive' | 'notes' | 'finish'
/** One thing the vet did, on its way to the server. `at` is the address of the visit. */
export type Waiting = { id: string; at: string; step: FarmStep; body: object; error: string }

/** An id made on the phone. The server saves each one once, so sending twice does no harm. */
export const newId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => Math.floor(letter === 'x' ? Math.random() * 16 : 8 + Math.random() * 4).toString(16))

type Tools = {
  read: () => Promise<Waiting[]>
  write: (items: Waiting[]) => Promise<unknown>
  post: (item: Waiting) => Promise<unknown>
  /** The words of a refusal that stays the same when it is sent again. Empty: try later. */
  refusalOf: (error: unknown) => string
}

/** Keeps things on the phone first and sends them in the order they were done. */
export function createQueue({ read, write, post, refusalOf }: Tools) {
  let items: readonly Waiting[] = []
  let turn: Promise<unknown> = Promise.resolve()
  let sending: Promise<void> | undefined
  const listeners = new Set<() => void>()
  /** One change after the other. The phone is read each time: a logout may have emptied it. */
  const change = (next: (now: Waiting[]) => Waiting[]) => {
    const done = turn.then(async () => {
      const before = await read()
      const after = next(before)
      if (after !== before) await write(after)
      items = after
      listeners.forEach((listener) => listener())
    })
    turn = done.catch(() => undefined)
    return done
  }
  const sendAll = async () => {
    const tried = new Set<string>()
    for (;;) {
      await change((now) => now)
      const item = items.find(({ id, error }) => !error && !tried.has(id))
      if (!item) return
      tried.add(item.id)
      try {
        await post(item)
      } catch (error) {
        const refusal = refusalOf(error)
        // No network: the later ones wait too, because a treatment cannot come before the arrival.
        if (!refusal) return
        await change((now) => now.map((one) => (one.id === item.id ? { ...one, error: refusal } : one)))
        continue
      }
      await change((now) => now.filter(({ id }) => id !== item.id))
    }
  }
  return {
    items: () => items,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    load: () => change((now) => now),
    /** Done when it is safe on the phone. Fails when the phone could not keep it. */
    add: (item: Omit<Waiting, 'error'>) => change((now) => [...now, { ...item, error: '' }]),
    remove: (id: string) => change((now) => now.filter((one) => one.id !== id)),
    /** Refused ones are tried again too, such as after a new registration paper. */
    retry: () => change((now) => (now.some(({ error }) => error) ? now.map((one) => ({ ...one, error: '' })) : now)),
    /** Two calls at the same time are one. */
    send: () => {
      sending ??= sendAll().finally(() => {
        sending = undefined
      })
      return sending
    },
  }
}

type Phone = {
  get: () => Promise<string | null>
  set: (saved: string) => Promise<unknown>
  /** Who is logged in now. */
  person: () => Promise<string | undefined>
}
/**
 * What waits, under the name of the person who did it. An ended login empties the phone, so there is a copy as long as the app is open:
 * the same person finds everything again after the next login, and nobody else does.
 */
export function keepFor({ get, set, person }: Phone) {
  let copy: { who: string; items: Waiting[] } | undefined
  const write = async (items: Waiting[]) => {
    const who = await person()
    if (!who) {
      if (!items.length) return
      throw new Error('Please log in again.')
    }
    copy = { items, who }
    await set(JSON.stringify(copy))
  }
  const read = async () => {
    const [who, saved] = await Promise.all([person(), get()])
    if (!who) return []
    const kept = saved ? (JSON.parse(saved) as { who?: string; items: Waiting[] }) : undefined
    if (kept?.who === who) {
      copy = { items: kept.items, who }
      return kept.items
    }
    if (copy?.who !== who) copy = undefined
    if (!copy) return []
    await write(copy.items)
    return copy.items
  }
  return { read, write }
}

type Point = { latitude: number; longitude: number }
/** Good enough to compare farms: degrees of longitude are shorter away from the equator. */
const distance = (a: Point, b: Point) => Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos((a.latitude * Math.PI) / 180))

/** The farms in the order of a short way: always on to the nearest one that is left. */
export function routeOf<T extends { place: Point }>(start: Point, stops: readonly T[]) {
  const left = [...stops]
  const route: T[] = []
  let here = start
  while (left.length) {
    const next = left.reduce((best, stop) => (distance(here, stop.place) < distance(here, best.place) ? stop : best))
    left.splice(left.indexOf(next), 1)
    route.push(next)
    here = next.place
  }
  return route
}

const words = ({ latitude, longitude }: Point) => `${latitude},${longitude}`
/** The whole way on the map. Google takes nine stops before the last one. */
export const mapLink = (start: Point, stops: readonly Point[]) => {
  const shown = stops.slice(0, 10)
  const between = shown.slice(0, -1).map(words).join('|')
  return `https://www.google.com/maps/dir/?api=1&origin=${words(start)}&destination=${words(shown.at(-1) ?? start)}${between ? `&waypoints=${encodeURIComponent(between)}` : ''}`
}
