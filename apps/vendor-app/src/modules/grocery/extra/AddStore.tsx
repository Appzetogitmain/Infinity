import { useState } from 'react'
import { Image, StyleSheet } from 'react-native'
import { storeTypes } from '@shared/contracts/grocery'
import { ownedStoreSchema, registerStoreSchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto, RegisterStore } from '@shared/contracts/grocery/partner'
import { paiseOf } from '@shared/contracts/grocery/partner-extra'
import { ApiRequestError } from '@shared/contracts/http'
import { api, photoUrl } from '../../../api'
import { locate } from '../../../location'
import { Box, Button, Choices, Input, Page, Strong, Text } from '../../../ui'
import { messageOf, useBusy } from '../../../useLoad'
import { toTime } from '../model'
import { rupeesText, typeName } from './shared'

const typeOptions = storeTypes.map((type) => [type, typeName(type)] as const)

const fields = [
  ['name', 'Store name', { maxLength: 120 }],
  ['ownerName', 'Owner name', { autoComplete: 'name', maxLength: 80 }],
  ['phone', 'Phone for customers', { keyboardType: 'phone-pad', maxLength: 14 }],
  ['addressLine', 'Shop number, building and street', { maxLength: 200 }],
  ['area', 'Area (optional)', { maxLength: 100 }],
  ['city', 'City', { maxLength: 80 }],
  ['state', 'State', { maxLength: 80 }],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
] as const
type Name = (typeof fields)[number][0]

/**
 * The form for one more store. The owner and the timings start as those of the store that is open, because
 * they are usually the same; everything about the place is empty. An admin has to switch the new store on.
 */
export function AddStore({ from, onBack, onDone }: {
  from: OwnedStoreDto
  onBack: () => void
  onDone: (store: OwnedStoreDto) => Promise<void>
}) {
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: '',
    area: '',
    city: '',
    name: '',
    ownerName: from.ownerName,
    phone: from.phone,
    pincode: '',
    state: '',
  })
  const [storeType, setType] = useState(from.storeType)
  const [image, setImage] = useState('')
  const [openTime, setOpen] = useState(from.openTime)
  const [closeTime, setClose] = useState(from.closeTime)
  const [minutes, setMinutes] = useState(String(from.deliveryMinutes))
  const [minOrder, setMinOrder] = useState(rupeesText(from.minOrderPaise))
  const [location, setLocation] = useState<RegisterStore['location']>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [locating, runPlace] = useBusy()
  const [sending, runSend] = useBusy()

  const findPlace = () =>
    runPlace(async () => {
      try {
        setLocation(await locate())
        setErrors((now) => ({ ...now, location: '' }))
      } catch (e) {
        setErrors((now) => ({ ...now, location: messageOf(e) }))
      }
    })

  const send = () => {
    const wrong: Record<string, string> = {}
    const opens = toTime(openTime)
    const closes = toTime(closeTime)
    const minOrderPaise = paiseOf(minOrder.trim() || '0')
    if (opens === undefined) wrong.openTime = 'Use a 24-hour time such as 09:30.'
    if (closes === undefined) wrong.closeTime = 'Use a 24-hour time such as 22:00.'
    if (minOrderPaise === undefined) wrong.minOrderPaise = 'Enter an amount, such as 100.'
    if (!/^\d{1,3}$/.test(minutes.trim())) wrong.deliveryMinutes = 'The delivery time must be 5 to 180 minutes.'
    if (!location) wrong.location = 'Tap "Use my current location" first.'
    const checked = registerStoreSchema.safeParse({
      ...values, closeTime: closes, deliveryMinutes: Number(minutes), image: image.trim(), location, minOrderPaise, openTime: opens, storeType,
    })
    if (!checked.success || Object.keys(wrong).length) {
      const found = Object.fromEntries((checked.error?.issues ?? []).map(({ path, message }) => [String(path[0]), message]))
      if (found.deliveryMinutes) found.deliveryMinutes = 'The delivery time must be 5 to 180 minutes.'
      if (found.image) found.image = 'The photo link must start with https://'
      if (found.minOrderPaise) found.minOrderPaise = 'This amount is too high.'
      return setErrors({ ...found, ...wrong, all: 'Please correct the fields above.' })
    }
    setErrors({})
    void runSend(async () => {
      try {
        await onDone(await api('/grocery/partner/stores', ownedStoreSchema, { body: checked.data, method: 'POST' }))
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  }
  const error = (name: string) => (errors[name] ? { error: errors[name] } : {})
  const photo = image.trim()

  return (
    <Page onBack={onBack} title="Add store">
      <Text tone="muted">Tell us about the new store. An admin checks it, and then customers can order from it.</Text>
      {fields.slice(0, 1).map(([name, label, props]) => (
        <Input key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} {...error(name)} />
      ))}
      <Choices label="Type of store" onPress={setType} options={typeOptions} value={storeType} />
      {fields.slice(1).map(([name, label, props]) => (
        <Input key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} {...error(name)} />
      ))}

      <Box>
        <Strong>{location ? 'Location saved' : 'Where is the store?'}</Strong>
        <Text tone="muted">Be at the new store when you tap this. It decides which customers it can deliver to.</Text>
        <Button busy={locating} disabled={sending} label={location ? 'Update location' : 'Use my current location'} onPress={() => void findPlace()} tone="soft" />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Box>

      <Box>
        <Strong>Timings</Strong>
        <Text size="caption" tone="muted">24-hour time, such as 09:00 and 22:00. Leave both empty when the store is always open.</Text>
        <Input label="Opens at" maxLength={5} onChangeText={setOpen} placeholder="09:00" value={openTime} {...error('openTime')} />
        <Input label="Closes at" maxLength={5} onChangeText={setClose} placeholder="22:00" value={closeTime} {...error('closeTime')} />
        <Input keyboardType="number-pad" label="Usual delivery time (minutes)" maxLength={3} onChangeText={setMinutes} value={minutes} {...error('deliveryMinutes')} />
        <Input keyboardType="decimal-pad" label="Smallest order you take (₹). 0 is any order." maxLength={9} onChangeText={setMinOrder} value={minOrder} {...error('minOrderPaise')} />
      </Box>

      <Input autoCapitalize="none" keyboardType="url" label="Store photo link, starts with https:// (optional)" maxLength={500} onChangeText={setImage} value={image} {...error('image')} />
      {/^https:\/\/\S+$/.test(photo) && <Image accessibilityLabel="Store photo" source={{ uri: photoUrl(photo) }} style={styles.photo} />}

      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={sending} disabled={locating} label="Submit for approval" onPress={send} />
    </Page>
  )
}

const styles = StyleSheet.create({
  photo: { aspectRatio: 2, borderRadius: 16, width: '100%' },
})
