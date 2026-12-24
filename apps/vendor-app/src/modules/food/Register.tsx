import { useState } from 'react'
import type { ReactNode } from 'react'
import { createRestaurantSchema, ownedRestaurantSchema } from '@shared/contracts/food'
import type { CreateRestaurant, OwnedRestaurantDto } from '@shared/contracts/food'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../../api'
import { locate } from '../../location'
import { Box, Choices, Page, Row, Strong, Button, Input, Text } from '../../ui'
import { messageOf } from '../../useLoad'

const fields = [
  ['name', 'Restaurant name', {}],
  ['ownerName', 'Owner name', { autoComplete: 'name' }],
  ['phone', 'Phone for customers and drivers', { keyboardType: 'phone-pad' }],
  ['addressLine', 'Shop number, building and street', {}],
  ['area', 'Area (optional)', {}],
  ['city', 'City', {}],
  ['state', 'State', {}],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
  ['cuisines', 'Cuisines, with commas (optional)', { placeholder: 'South Indian, Chinese' }],
  ['fssaiNumber', 'FSSAI licence number', { keyboardType: 'number-pad', maxLength: 14 }],
  ['gstNumber', 'GST number (optional)', { autoCapitalize: 'characters', maxLength: 15 }],
] as const
type Name = (typeof fields)[number][0]
const yesNo = [['yes', 'Yes'], ['no', 'No']] as const

/** The form for a new restaurant. Until it is approved, the owner can correct it and send it again. */
export function Register({
  phone,
  shop,
  onDone,
  onBack,
  children,
}: {
  phone: string
  shop?: OwnedRestaurantDto | undefined
  onDone: (id?: string) => Promise<void>
  onBack?: () => void
  children?: ReactNode
}) {
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: shop?.addressLine ?? '',
    area: shop?.area ?? '',
    city: shop?.city ?? '',
    cuisines: shop?.cuisines.join(', ') ?? '',
    fssaiNumber: shop?.fssaiNumber ?? '',
    gstNumber: shop?.gstNumber ?? '',
    name: shop?.name ?? '',
    ownerName: shop?.ownerName ?? '',
    phone: shop?.phone ?? phone,
    pincode: shop?.pincode ?? '',
    state: shop?.state ?? '',
  })
  const [isPureVeg, setPureVeg] = useState(shop?.isPureVeg ?? false)
  const [priceIncludesGst, setIncludes] = useState(shop?.priceIncludesGst ?? false)
  const [location, setLocation] = useState<CreateRestaurant['location'] | undefined>(shop?.location)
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
    const checked = createRestaurantSchema.safeParse({
      ...shop, // keeps the opening hours and other settings
      ...values,
      cuisines: values.cuisines.split(',').map((text) => text.trim()).filter(Boolean),
      isPureVeg,
      location,
      priceIncludesGst,
    })
    if (!checked.success) {
      const wrong = Object.fromEntries(checked.error.issues.map(({ path, message }) => [String(path[0]), message]))
      return setErrors({ ...wrong, ...(location ? {} : { location: 'Tap "Use my current location" first.' }), all: 'Please correct the fields above.' })
    }
    setBusy(true)
    setErrors({})
    try {
      const saved = await api(shop ? `/food/partner/restaurants/${shop.id}` : '/food/partner/restaurants', ownedRestaurantSchema, {
        body: checked.data,
        method: shop ? 'PUT' : 'POST',
      })
      await onDone(saved.id)
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
    }
    setBusy(false)
  }

  return (
    <Page {...(onBack ? { onBack } : {})} title={shop ? 'Restaurant details' : 'Add your restaurant'}>
      <Text tone="muted">An admin checks these details. After that you can change them only through support.</Text>
      {fields.map(([name, label, props]) => (
        <Input
          key={name}
          label={label}
          onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))}
          value={values[name]}
          {...props}
          {...(errors[name] ? { error: errors[name] } : {})}
        />
      ))}
      <Choices label="Only vegetarian food?" onPress={(id) => setPureVeg(id === 'yes')} options={yesNo} value={isPureVeg ? 'yes' : 'no'} />
      <Choices label="Do your menu prices include GST?" onPress={(id) => setIncludes(id === 'yes')} options={yesNo} value={priceIncludesGst ? 'yes' : 'no'} />
      <Box>
        <Row>
          <Strong>{location ? 'Location saved' : 'Where is the restaurant?'}</Strong>
        </Row>
        <Text tone="muted">Be at the restaurant when you tap this. Drivers are sent to this point.</Text>
        <Button disabled={busy} label={location ? 'Update location' : 'Use my current location'} onPress={() => void findPlace()} />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Box>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button disabled={busy} label="Send for approval" onPress={() => void send()} />
      {children}
    </Page>
  )
}
