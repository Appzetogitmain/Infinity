import { useState } from 'react'
import type { ReactNode } from 'react'
import { createRestaurantSchema, ownedRestaurantSchema } from '@shared/contracts/food'
import type { CreateRestaurant, OwnedRestaurantDto } from '@shared/contracts/food'
import { ApiRequestError } from '@shared/contracts/http'
import { MapPin } from 'lucide-react-native'
import { api } from '../../api'
import type { Prefill } from '../../signup/model'
import { locate } from '../../location'
import { Button, Card, Choices, Input, Page, Text, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'

/** The form in the order an owner thinks of it: the restaurant, where it is, its licences. */
const groups = [
  ['Your restaurant', [
    ['name', 'Restaurant name', {}],
    ['ownerName', 'Owner name', { autoComplete: 'name' }],
    ['phone', 'Phone for customers and drivers', { keyboardType: 'phone-pad', maxLength: 10 }],
    ['cuisines', 'Cuisines, with commas (optional)', { placeholder: 'South Indian, Chinese' }],
  ]],
  ['Address', [
    ['addressLine', 'Shop number, building and street', {}],
    ['area', 'Area (optional)', {}],
    ['city', 'City', {}],
    ['state', 'State', {}],
    ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
  ]],
  ['Licences', [
    ['fssaiNumber', 'FSSAI licence number, 14 digits', { keyboardType: 'number-pad', maxLength: 14 }],
    ['gstNumber', 'GST number (optional)', { autoCapitalize: 'characters', maxLength: 15 }],
  ]],
] as const
type Name = (typeof groups)[number][1][number][0]
const yesNo = [['yes', 'Yes'], ['no', 'No']] as const

/** The form for a new restaurant. Until it is approved, the owner can correct it and send it again. */
export function Register({ phone, ownerName = '', shop, prefill, onDone, onBack, children }: {
  /** The number the partner logged in with: the first guess for the restaurant's phone. */
  phone: string
  ownerName?: string
  shop?: OwnedRestaurantDto | undefined
  /** From the partner's sign-up, for a restaurant that is new. */
  prefill?: Prefill | undefined
  onDone: (id: string) => Promise<void>
  onBack?: (() => void) | undefined
  /** Shown under the form, such as the login with "Log out". */
  children?: ReactNode
}) {
  const say = useSay()
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: shop?.addressLine ?? prefill?.addressLine ?? '',
    area: shop?.area ?? '',
    city: shop?.city ?? prefill?.city ?? '',
    cuisines: shop?.cuisines.join(', ') ?? '',
    fssaiNumber: shop?.fssaiNumber ?? prefill?.fssaiNumber ?? '',
    gstNumber: shop?.gstNumber ?? prefill?.gstNumber ?? '',
    name: shop?.name ?? prefill?.businessName ?? '',
    ownerName: shop?.ownerName ?? prefill?.ownerName ?? ownerName,
    phone: shop?.phone ?? phone,
    pincode: shop?.pincode ?? prefill?.pincode ?? '',
    state: shop?.state ?? prefill?.state ?? '',
  })
  const [isPureVeg, setPureVeg] = useState(shop?.isPureVeg ?? false)
  const [priceIncludesGst, setIncludes] = useState(shop?.priceIncludesGst ?? false)
  const [location, setLocation] = useState<CreateRestaurant['location'] | undefined>(shop?.location)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const [isLocating, find] = useBusy()

  const findPlace = () =>
    void find(async () => {
      try {
        setLocation(await locate())
        setErrors((now) => ({ ...now, location: '' }))
      } catch (e) {
        setErrors((now) => ({ ...now, location: messageOf(e) }))
      }
    })

  const send = () => {
    const checked = createRestaurantSchema.safeParse({
      ...shop, // keeps the opening hours and other settings
      ...values,
      cuisines: values.cuisines.split(',').map((text) => text.trim()).filter(Boolean),
      isPureVeg,
      location,
      priceIncludesGst,
    })
    if (!checked.success) {
      const wrong: Record<string, string> = {}
      for (const { path, message } of checked.error.issues) wrong[String(path[0])] ??= message
      setErrors({ ...wrong, ...(location ? {} : { location: 'Tap "Use my current location" first.' }), all: 'Some fields need a correction. They are marked in red.' })
      return say('Some fields need a correction.')
    }
    setErrors({})
    void run(async () => {
      try {
        const saved = await api(shop ? `/food/partner/restaurants/${shop.id}` : '/food/partner/restaurants', ownedRestaurantSchema, {
          body: checked.data,
          method: shop ? 'PUT' : 'POST',
        })
        await onDone(saved.id)
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  }

  return (
    <Page onBack={onBack} title={shop ? 'Restaurant details' : 'Add your restaurant'}>
      <Text size="caption" tone="muted">An admin checks these details before you get orders. After approval they change only through support.</Text>
      {shop?.status === 'rejected' && shop.rejectionReason !== '' && <Text tone="danger">Not accepted: {shop.rejectionReason}</Text>}
      {groups.map(([title, fields]) => (
        <Card key={title} title={title}>
          {fields.map(([name, label, props]) => (
            <Input error={errors[name]} key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} />
          ))}
          {title === 'Your restaurant' && (
            <Choices label="Only vegetarian food?" onPress={(id) => setPureVeg(id === 'yes')} options={yesNo} value={isPureVeg ? 'yes' : 'no'} />
          )}
          {title === 'Licences' && (
            <Choices label="Do your menu prices include GST?" onPress={(id) => setIncludes(id === 'yes')} options={yesNo} value={priceIncludesGst ? 'yes' : 'no'} />
          )}
        </Card>
      ))}
      <Card title={location ? 'Location saved' : 'Where is the restaurant?'}>
        <Text size="caption" tone="muted">Be at the restaurant when you tap this. Delivery partners are sent to this point.</Text>
        <Button busy={isLocating} icon={MapPin} label={location ? 'Update the location' : 'Use my current location'} onPress={findPlace} tone="soft" />
        {errors.location ? <Text size="caption" tone="danger">{errors.location}</Text> : null}
      </Card>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label={shop ? 'Send again for approval' : 'Send for approval'} onPress={send} />
      {children}
    </Page>
  )
}
