import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import type { z } from 'zod'
import { z as zod } from 'zod'
import { api } from '../../api'
import { readSaved, storage } from '../../storage'
import { useSay } from '../../ui'
import { reasonOf } from './parts'
import { sendAll } from './model'
import type { Scan, Sent } from './model'

/** Scans survive a bad connection in the back of a warehouse: they are kept on the phone and sent in order. */

const KEY = 'warehousing-scans'
const EVERY = 8_000

/** The server never got it, or could not answer. Anything else is a real answer. */
const isLost = (error: unknown) => !(error instanceof ApiRequestError) || error.status >= 500 || error.status === 429 || error.status === 401

export function useScanQueue() {
  const say = useSay()
  const [queue, setQueue] = useState<readonly Scan[]>([])
  const now = useRef<readonly Scan[]>([])
  const ready = useRef<Promise<void>>(undefined)
  const sending = useRef(false)
  /** Grows with each scan that was sent later, so an open page loads again. */
  const [sentLater, setSentLater] = useState(0)

  const keep = useCallback(async (next: readonly Scan[]) => {
    now.current = next
    setQueue(next)
    await storage.setItem(KEY, JSON.stringify(next))
  }, [])
  const load = useCallback(() => (ready.current ??= readSaved<Scan[]>(KEY).then((saved) => {
    now.current = saved ?? []
    setQueue(now.current)
  })), [])

  const flush = useCallback(async () => {
    await load()
    if (sending.current || !now.current.length) return
    sending.current = true
    try {
      const send = (scan: Scan): Promise<Sent> =>
        api(scan.path, zod.unknown(), { body: scan.body, method: 'POST' }).then(() => 'done' as const, (error: unknown) => (isLost(error) ? ('later' as const) : { refused: reasonOf(error) }))
      await sendAll(now.current, send, async ({ id, label }, refused) => {
        await keep(now.current.filter((one) => one.id !== id))
        if (refused) say(`${label} was not saved: ${refused}`)
        setSentLater((count) => count + 1)
      })
    } finally {
      sending.current = false
    }
  }, [keep, load, say])

  useEffect(() => {
    void flush()
    const timer = setInterval(() => void flush(), EVERY)
    return () => clearInterval(timer)
  }, [flush])

  /** Sends one scan. Undefined: it is kept on the phone. A refusal of the server is thrown. */
  const save = useCallback(async <T extends z.ZodType>(scan: Scan, schema: T): Promise<z.infer<T> | undefined> => {
    await load()
    if (!now.current.length) {
      try {
        return await api(scan.path, schema, { body: scan.body, method: 'POST' })
      } catch (error) {
        if (!isLost(error)) throw error
      }
    }
    // Older scans go first, or the server would refuse this one.
    await keep([...now.current, scan])
    say('No connection. The scan is kept on this phone and sent later.', 'success')
    return undefined
  }, [keep, load, say])

  return { queue, save, sentLater }
}
export type Scans = ReturnType<typeof useScanQueue>
const ScansContext = createContext<Scans>({ queue: [], save: () => Promise.reject(new Error('No scans here')), sentLater: 0 })
export const ScansProvider = ScansContext.Provider
export const useScans = () => useContext(ScansContext)
