import { useState } from 'react'
import type { ReactNode } from 'react'
import { Image, StyleSheet } from 'react-native'
import { storeTypes } from '@shared/contracts/grocery'
import { ownedStoreSchema, registerStoreSchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto, RegisterStore } from '@shared/contracts/grocery/partner'
import { ApiRequestError } from '@shared/contracts/http'
import { api, photoUrl } from '../../api'
import { locate } from '../../location'
import type { Prefill } from '../../signup/model'
import { Box, Button, Choices, Input, Page, Strong, Text } from '../../ui'
import { messageOf } from '../../useLoad'
import { inForm, toPaise, toTime } from './model'

const typeNames: Record<(typeof storeTypes)[number], string> = {
  grocery: 'Grocery',
  kirana: 'Kirana',
  supermarket: 'Supermarket',
  pet: 'Pet supplies',
  electronics: 'Electronics',
  stationery: 'Stationery',
  general: 'General store',
}
export const typeName = (type: OwnedStoreDto['storeType']) => typeNames[type]
const typeOptions = storeTypes.map((type) => [type, typeNames[type]] as const)

const fields = [
  ['name', 'Store name', {}],
  ['ownerName', 'Owner name', { autoComplete: 'name' }],
  ['phone', 'Phone for customers', { keyboardType: 'phone-pad' }],
  ['addressLine', 'Shop number, building and street', {}],
  ['area', 'Area (optional)', {}],
  ['city', 'City', {}],
  ['state', 'State', {}],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
] as const
type Name = (typeof fields)[number][0]

/**
 * The form for a new store, and for changing one. A new store is hidden from customers
 * until an admin switches it on.
 */
export function StoreForm({ phone, ownerName, store, prefill, onDone, onBack, children }: {
  phone: string
  ownerName: string
  store?: OwnedStoreDto | undefined
  /** From the partner's sign-up, for a store that is new. */
  prefill?: Prefill | undefined
  onDone: (id: string) => Promise<void>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: store?.addressLine ?? prefill?.addressLine ?? '',
    area: store?.area ?? '',
    city: store?.city ?? prefill?.city ?? '',
    name: store?.name ?? prefill?.businessName ?? '',
    ownerName: store?.ownerName ?? prefill?.ownerName ?? ownerName,
    phone: store?.phone ?? phone,
    pincode: store?.pincode ?? prefill?.pincode ?? '',
    state: store?.state ?? prefill?.state ?? '',
  })
  const [storeType, setType] = useState(store?.storeType ?? 'grocery')
  const [image, setImage] = useState(store?.image ?? '')
  const [openTime, setOpen] = useState(store?.openTime ?? '')
  const [closeTime, setClose] = useState(store?.closeTime ?? '')
  const [minutes, setMinutes] = useState(String(store?.deliveryMinutes ?? 30))
  const [minOrder, setMinOrder] = useState(store ? inForm(store.minOrderPaise) : '0')
  const [location, setLocation] = useState<RegisterStore['location'] | undefined>(store?.location)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const findPlace = async () => {
    setBusy(true)
    try {
      setLocation(await locate())
      setErrors((now) => ({ ...now, location: '' }))
    } catch (e) {
      setErrors((now) => ({ ...now, location: messageOf(e) }))
    }
    setBusy(false)
  }

  const send = async () => {
    const wrong: Record<string, string> = {}
    const opens = toTime(openTime)
    const closes = toTime(closeTime)
    const minOrderPaise = toPaise(minOrder.trim() || '0')
    if (opens === undefined) wrong.openTime = 'Use a 24-hour time such as 09:30.'
    if (closes === undefined) wrong.closeTime = 'Use a 24-hour time such as 22:00.'
    if (minOrderPaise === undefined) wrong.minOrderPaise = 'Enter an amount, such as 100.'
    if (!location) wrong.location = 'Tap "Use my current location" first.'
    const checked = registerStoreSchema.safeParse({
      ...values, closeTime: closes, deliveryMinutes: Number(minutes), image: image.trim(), location, minOrderPaise, openTime: opens, storeType,
    })
    if (!checked.success || Object.keys(wrong).length) {
      const found = Object.fromEntries((checked.error?.issues ?? []).map(({ path, message }) => [String(path[0]), message]))
      if (found.deliveryMinutes) found.deliveryMinutes = 'The delivery time must be 5 to 180 minutes.'
      if (found.image) found.image = 'The photo link must start with https://'
      return setErrors({ ...found, ...wrong, all: 'Please correct the fields above.' })
    }
    setBusy(true)
    setErrors({})
    try {
      const saved = await api(store ? `/grocery/partner/stores/${store.id}` : '/grocery/partner/stores', ownedStoreSchema, {
        body: checked.data,
        method: store ? 'PUT' : 'POST',
      })
      await onDone(saved.id)
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
    }
    setBusy(false)
  }
  const error = (name: string) => (errors[name] ? { error: errors[name] } : {})

  return (
    <Page {...(onBack ? { onBack } : {})} title={store ? 'Store details' : 'Become a seller'}>
      {!store && <Text tone="muted">Tell us about your store. An admin checks it, and then customers can order from you.</Text>}
      {fields.slice(0, 1).map(([name, label, props]) => (
        <Input key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} {...error(name)} />
      ))}
      <Choices label="Type of store" onPress={setType} options={typeOptions} value={storeType} />
      {fields.slice(1).map(([name, label, props]) => (
        <Input key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} {...error(name)} />
      ))}

      <Box>
        <Strong>{location ? 'Location saved' : 'Where is the store?'}</Strong>
        <Text tone="muted">Be at the store when you tap this. It decides which customers you can deliver to.</Text>
        <Button disabled={busy} label={location ? 'Update location' : 'Use my current location'} onPress={() => void findPlace()} />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Box>

      <Box>
        <Strong>Timings</Strong>
        <Text size="caption" tone="muted">24-hour time, such as 09:00 and 22:00. Leave both empty when you are always open.</Text>
        <Input label="Opens at" maxLength={5} onChangeText={setOpen} placeholder="09:00" value={openTime} {...error('openTime')} />
        <Input label="Closes at" maxLength={5} onChangeText={setClose} placeholder="22:00" value={closeTime} {...error('closeTime')} />
        <Input keyboardType="number-pad" label="Usual delivery time (minutes)" maxLength={3} onChangeText={setMinutes} value={minutes} {...error('deliveryMinutes')} />
        <Input keyboardType="decimal-pad" label="Smallest order you take (₹). 0 is any order." maxLength={9} onChangeText={setMinOrder} value={minOrder} {...error('minOrderPaise')} />
      </Box>

      <Input autoCapitalize="none" keyboardType="url" label="Store photo link, starts with https:// (optional)" maxLength={500} onChangeText={setImage} value={image} {...error('image')} />
      {/^(https:\/\/|\/files\/)\S+$/.test(image.trim()) && <Image accessibilityLabel="Store photo" source={{ uri: photoUrl(image.trim()) }} style={styles.photo} />}

      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button disabled={busy} label={store ? 'Save' : 'Submit for approval'} onPress={() => void send()} />
      {children}
    </Page>
  )
}

const styles = StyleSheet.create({
  photo: { aspectRatio: 2, borderRadius: 16, width: '100%' },
})
