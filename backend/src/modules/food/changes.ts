import { EventEmitter, once } from 'node:events'

/**
 * Tells the open apps at once that an admin changed something: a category, a restaurant, a dish, a banner.
 *
 * ponytail: knows only the changes made through this server process. The apps find any other change when they ask by
 * themselves. If the API ever runs more than once, send the changes through PostgreSQL (LISTEN) instead.
 */
const signal = new EventEmitter().setMaxListeners(0)
/** Goes up with every change. It starts at the time, so an app also notices that the server was started again. */
let version = Date.now()

export function changed() {
  version++
  signal.emit('change')
}

/** The newest version. An app that has seen it already gets its answer at the next change, or after 25 seconds. */
export async function nextVersion(seen: number, longest = 25_000) {
  if (seen === version) await once(signal, 'change', { signal: AbortSignal.timeout(longest) }).catch(() => {})
  return version
}
