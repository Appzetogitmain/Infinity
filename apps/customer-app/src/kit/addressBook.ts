import { useEffect, useMemo, useState } from 'react'
import { addressSchema } from '@shared/contracts/addresses'
import type { Address } from '@shared/contracts/addresses'
import { AT_HOME, metresBetween, toDelivery } from '../places'
import type { Place } from '../places'
import { readSaved, storage } from '../storage'
import { newId } from './format'

export type SavedAddress = Address & { id: string }
type Saved = {
  addresses: SavedAddress[]
  addressId: string | null
  /** Where the app was when `addressId` was picked. At another place the pick no longer counts. */
  pickedAt?: string
}

/** Id of the place that is chosen on the home page, which is not a saved address. */
export const HERE = 'here'

const KEY = 'addresses'
/** Food kept the addresses before the other modules needed them. */
const OLD_KEY = 'food'

/**
 * The addresses saved on this phone, the same in every module. Undefined until they are read.
 * `place` is the one on the home page. Modules deliver there until another address is picked.
 */
export function useAddressBook(place?: Place) {
  const [saved, setSaved] = useState<Saved>()

  useEffect(() => {
    void (async () => {
      const found =
        (await readSaved<Saved>(KEY).catch(() => undefined)) ??
        (await readSaved<Partial<Saved>>(OLD_KEY).catch(() => undefined))
      setSaved({ addressId: found?.addressId ?? null, addresses: found?.addresses ?? [], pickedAt: found?.pickedAt })
    })()
  }, [])
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const at = place && `${place.latitude},${place.longitude}`
  const actions = useMemo(() => {
    const update = (change: (now: Saved) => Saved) => setSaved((now) => now && change(now))
    return {
      saveAddress: (address: Address) => {
        const id = newId()
        update((now) => ({ addressId: id, pickedAt: at, addresses: [{ ...address, id }, ...now.addresses] }))
      },
      selectAddress: (addressId: string) => update((now) => ({ ...now, addressId, pickedAt: at })),
      removeAddress: (id: string) =>
        update((now) => {
          const addresses = now.addresses.filter((address) => address.id !== id)
          return { ...now, addresses, addressId: now.addressId === id ? (addresses[0]?.id ?? null) : now.addressId }
        }),
    }
  }, [at])

  return useMemo(() => {
    if (!saved) return undefined
    const { addresses, addressId, pickedAt } = saved
    // Without a pincode nothing can be delivered there.
    const checked = place && addressSchema.safeParse(toDelivery(place))
    const here = checked?.success ? { ...checked.data, id: HERE } : undefined
    const picked = [...(here ? [here] : []), ...addresses].find(({ id }) => id === addressId)
    const near = place && addresses.find(({ location }) => metresBetween(location, place) < AT_HOME)
    return {
      ...actions,
      addresses,
      here,
      address: here && pickedAt !== at ? (near ?? here) : (picked ?? here),
    }
  }, [actions, at, place, saved])
}
export type AddressBook = NonNullable<ReturnType<typeof useAddressBook>>
