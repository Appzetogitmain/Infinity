import { useEffect, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { farmVisitSchema, treatmentSchema } from '@shared/contracts/pet-care/livestock'
import type { FarmVisitDto } from '@shared/contracts/pet-care/livestock'
import { api } from '../../api'
import { readSaved, storage } from '../../storage'
import { createQueue, keepFor, newId } from './livestockFarm'
import type { FarmStep } from './livestockFarm'
import { whyOf } from './why'

const KEY = 'petFarmQueue'
const SEND_EVERY = 30_000
/** A weak network can hold an answer back for minutes. The next try is the same note, so nothing is saved twice. */
const PATIENCE = 30_000

/** Refusals that stay as they are. After anything else, such as a server that restarts, it is tried again. */
const isFinal = (error: unknown): error is ApiRequestError => error instanceof ApiRequestError && [400, 403, 404, 409, 422].includes(error.status)

const kept = keepFor({
  get: () => storage.getItem(KEY),
  person: async () => (await readSaved<{ phone: string }>('user'))?.phone,
  set: (saved) => storage.setItem(KEY, saved),
})
const queue = createQueue({
  ...kept,
  post: ({ at, step, body }) => {
    const sent = step === 'notes' ? api(`${at}/notes`, treatmentSchema, { body, method: 'POST' }) : api(`${at}/${step}`, farmVisitSchema, { body, method: 'POST' })
    return Promise.race([sent, new Promise((_, reject) => setTimeout(() => reject(new Error('No answer yet.')), PATIENCE))])
  },
  refusalOf: (error) => (isFinal(error) ? whyOf(error) : ''),
})

let timer: ReturnType<typeof setInterval> | undefined
/** From the first look at the farm visits on, for as long as the app is open: the vet may have gone on to another page. */
function start() {
  void queue.send().catch(() => undefined)
  timer ??= setInterval(() => {
    if (AppState.currentState === 'active' && queue.items().length) void queue.send().catch(() => undefined)
  }, SEND_EVERY)
}

/** What was done at this visit, or at all visits below this address, and has not reached the server yet. */
export function useWaiting(below: string) {
  const items = useSyncExternalStore(queue.subscribe, queue.items)
  useEffect(start, [])
  return items.filter(({ at }) => at === below || at.startsWith(`${below}/`))
}

/** Keeps it on the phone, then tries to send it. Tells what became of it. Throws only when the phone could not keep it. */
export async function keepAndSend(at: string, step: FarmStep, body: object, id = newId()): Promise<'sent' | 'waits' | 'refused'> {
  await queue.add({ at, body, id, step })
  // The first one may be a round that began before this was added.
  const sent = queue.send().then(queue.send).catch(() => undefined)
  // A weak network must not hold up the vet: it goes on behind.
  await Promise.race([sent, new Promise<void>((resolve) => setTimeout(() => resolve(), 6_000))])
  const left = queue.items().find((item) => item.id === id)
  return !left ? 'sent' : left.error ? 'refused' : 'waits'
}
export const sendNow = () => queue.retry().then(queue.send)
export const forget = (id: string) => queue.remove(id)

/* The open visits, for a farm without network. Logging out clears them, like everything on the phone. */
const visitsKey = (path: string) => `petFarmVisits${path}`
export const keepVisits = (path: string, visits: FarmVisitDto[]) =>
  storage.setItem(visitsKey(path), JSON.stringify(visits.filter(({ status }) => ['requested', 'confirmed', 'checked_in', 'in_service'].includes(status)))).catch(() => undefined)
export async function keptVisits(path: string) {
  const saved = await storage.getItem(visitsKey(path)).catch(() => null)
  const visits = saved ? farmVisitSchema.array().safeParse(JSON.parse(saved)) : undefined
  return visits?.success ? visits.data : undefined
}
