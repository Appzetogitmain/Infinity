import { useEffect, useMemo, useState } from 'react'
import type { Address } from '@shared/contracts/addresses'
import { readSaved, storage } from '../storage'
import { newId } from './format'

export type SavedAddress = Address & { id: string }
type Saved = { addresses: SavedAddress[]; addressId: string | null }

const KEY = 'addresses'
/** Food kept the addresses before the other modules needed them. */
const OLD_KEY = 'food'

/** The addresses saved on this phone, the same in every module. Undefined until they are read. */
export function useAddressBook() {
  const [saved, setSaved] = useState<Saved>()

  useEffect(() => {
    void (async () => {
      const found =
        (await readSaved<Saved>(KEY).catch(() => undefined)) ??
        (await readSaved<Partial<Saved>>(OLD_KEY).catch(() => undefined))
      setSaved({ addressId: found?.addressId ?? null, addresses: found?.addresses ?? [] })
    })()
  }, [])
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const actions = useMemo(() => {
    const update = (change: (now: Saved) => Saved) => setSaved((now) => now && change(now))
    return {
      saveAddress: (address: Address) => {
        const id = newId()
        update((now) => ({ addressId: id, addresses: [{ ...address, id }, ...now.addresses] }))
      },
      selectAddress: (addressId: string) => update((now) => ({ ...now, addressId })),
      removeAddress: (id: string) =>
        update((now) => {
          const addresses = now.addresses.filter((address) => address.id !== id)
          return { addresses, addressId: now.addressId === id ? (addresses[0]?.id ?? null) : now.addressId }
        }),
    }
  }, [])

  return useMemo(
    () =>
      saved && {
        ...actions,
        addresses: saved.addresses,
        address: saved.addresses.find(({ id }) => id === saved.addressId),
      },
    [actions, saved]
  )
}
export type AddressBook = NonNullable<ReturnType<typeof useAddressBook>>
