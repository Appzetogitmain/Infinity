import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert } from 'react-native'
import { salonSchema } from '@shared/contracts/beauty'
import type { SalonDto } from '@shared/contracts/beauty'
import { ApiRequestError } from '@shared/contracts/http'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { usePages } from '../../kit/pages'
import { messageOf } from '../../kit/useLoad'
import type { Choice } from './model'

export type Route =
  | { name: 'salon'; id: string }
  | { name: 'book'; salon: SalonDto; picks: Choice[] }
  /** `problem`: why the payment right after booking did not work. */
  | { name: 'visit'; id: string; problem?: string | undefined }
  | { name: 'move'; id: string; isLong: boolean }
  | { name: 'shop'; salon: Pick<SalonDto, 'id' | 'name'>; tab?: 'plans' | 'products' | 'courses'; pick?: string }
  | { name: 'purchase'; id: string; problem?: string | undefined }
  | { name: 'repair'; id: string; service: string }
  | { name: 'salons'; path: string }
  | { name: 'visits' | 'market' | 'saved' | 'profile' | 'purchases' }
  | { name: 'addresses' | 'new-address' }

const listSchema = z.array(salonSchema)

/** The reason of a wrong field says more than "correct the fields". */
export const reasonOf = (error: unknown) =>
  (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs something the customer asked for, once at a time, and keeps the reason when it fails. */
export function useAction(firstError = '') {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(firstError)
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(reasonOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run }
}

/** The open pages and the saved salons. */
function useBeautyState(user: User, onClose: () => void) {
  const pages = usePages<Route>()
  const book = useAddressBook(user.place)
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    // Without an answer the hearts are empty. Tapping one still works.
    api('/beauty/favorites', listSchema).then((list) => setSaved(new Set(list.map(({ id }) => id)))).catch(() => {})
  }, [])

  const toggleSaved = useCallback(
    async (id: string) => {
      const on = !saved.has(id)
      const show = (isOn: boolean) =>
        setSaved((now) => {
          const next = new Set(now)
          if (isOn) next.add(id)
          else next.delete(id)
          return next
        })
      show(on)
      try {
        await api(`/beauty/favorites/${id}`, z.null(), { method: on ? 'PUT' : 'DELETE' })
      } catch (e) {
        show(!on)
        Alert.alert('Could not save this', messageOf(e))
      }
    },
    [saved]
  )
  return useMemo(() => ({ ...pages, book, onClose, saved, toggleSaved, user }), [pages, book, onClose, saved, toggleSaved, user])
}

const BeautyContext = createContext<ReturnType<typeof useBeautyState> | undefined>(undefined)

export function BeautyProvider({ user, onClose, children }: { user: User; onClose: () => void; children: ReactNode }) {
  return <BeautyContext value={useBeautyState(user, onClose)}>{children}</BeautyContext>
}
export function useBeauty() {
  const beauty = useContext(BeautyContext)
  if (!beauty) throw new Error('useBeauty is used outside the salon module.')
  return beauty
}
