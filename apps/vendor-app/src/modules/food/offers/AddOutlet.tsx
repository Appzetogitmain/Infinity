import { useState } from 'react'
import { createRestaurantSchema, ownedRestaurantSchema } from '@shared/contracts/food'
import type { CreateRestaurant, OwnedRestaurantDto } from '@shared/contracts/food'
import { ApiRequestError } from '@shared/contracts/http'
import { MapPin } from 'lucide-react-native'
import { api } from '../../../api'
import { locate } from '../../../location'
import { Box, Button, Card, Choices, Input, Page, Strong, Text } from '../../../ui'
import { messageOf, useBusy } from '../../../useLoad'
import { hoursSummary } from '../model'

const groups = [
  ['Outlet', [
    ['name', 'Outlet name', { placeholder: 'For example Spice Hub, Vijay Nagar' }],
    ['addressLine', 'Shop number, building and street', {}],
    ['area', 'Area (optional)', {}],
    ['city', 'City', {}],
    ['state', 'State', {}],
    ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
  ]],
  ['Owner and contact', [
    ['ownerName', 'Owner name', { autoComplete: 'name' }],
    ['phone', 'Phone for customers and drivers', { keyboardType: 'phone-pad' }],
  ]],
  ['Food and licences', [
    ['cuisines', 'Cuisines, with commas (optional)', { placeholder: 'South Indian, Chinese' }],
    ['fssaiNumber', 'FSSAI licence number of this outlet', { keyboardType: 'number-pad', maxLength: 14 }],
    ['gstNumber', 'GST number (optional)', { autoCapitalize: 'characters', maxLength: 15 }],
  ]],
] as const
type Name = (typeof groups)[number][1][number][0]
const yesNo = [['yes', 'Yes'], ['no', 'No']] as const

/**
 * The form for one more restaurant of the same owner. It is sent with the same route and rules as the first one,
 * and an admin approves it before it can take orders. The owner, the kind of food and the opening hours start as
 * those of the outlet that is open; everything about the place is asked again.
 */
export function AddOutlet({ from, onBack, onAdded }: { from: OwnedRestaurantDto; onBack: () => void; onAdded: (outlet: OwnedRestaurantDto) => void }) {
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: '',
    area: '',
    city: '',
    cuisines: from.cuisines.join(', '),
    fssaiNumber: '',
    gstNumber: from.gstNumber,
    name: '',
    ownerName: from.ownerName,
    phone: from.phone,
    pincode: '',
    state: '',
  })
  const [isPureVeg, setPureVeg] = useState(from.isPureVeg)
  const [priceIncludesGst, setIncludes] = useState(from.priceIncludesGst)
  const [location, setLocation] = useState<CreateRestaurant['location']>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [finding, find] = useBusy()
  const [sending, send] = useBusy()

  const findPlace = () =>
    void find(async () => {
      try {
        setLocation(await locate())
        setErrors((was) => ({ ...was, location: '' }))
      } catch (e) {
        setErrors((was) => ({ ...was, location: messageOf(e) }))
      }
    })

  const submit = () => {
    const checked = createRestaurantSchema.safeParse({
      ...values,
      cuisines: values.cuisines.split(',').map((text) => text.trim()).filter(Boolean),
      isPureVeg,
      location,
      openingHours: from.openingHours,
      prepMinutes: from.prepMinutes,
      priceIncludesGst,
    })
    if (!checked.success) {
      const wrong = Object.fromEntries(checked.error.issues.map(({ path, message }) => [String(path[0]), message]))
      return setErrors({ ...wrong, ...(location ? {} : { location: 'Tap "Use my current location" first.' }), all: 'Please correct the fields above.' })
    }
    setErrors({})
    void send(async () => {
      try {
        onAdded(await api('/food/partner/restaurants', ownedRestaurantSchema, { body: checked.data, method: 'POST' }))
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })
  }

  return (
    <Page onBack={onBack} title="Add outlet">
      <Box>
        <Strong>New outlets go to the admin first</Strong>
        <Text tone="muted">An admin checks these details. The outlet can take orders after it is approved.</Text>
      </Box>
      {groups.map(([title, fields]) => (
        <Card key={title} title={title}>
          {fields.map(([name, label, props]) => (
            <Input
              key={name}
              label={label}
              onChangeText={(text) => setValues((was) => ({ ...was, [name]: text }))}
              value={values[name]}
              {...props}
              {...(errors[name] ? { error: errors[name] } : {})}
            />
          ))}
          {title === 'Food and licences' && (
            <>
              <Choices label="Only vegetarian food?" onPress={(id) => setPureVeg(id === 'yes')} options={yesNo} value={isPureVeg ? 'yes' : 'no'} />
              <Choices label="Do the menu prices include GST?" onPress={(id) => setIncludes(id === 'yes')} options={yesNo} value={priceIncludesGst ? 'yes' : 'no'} />
            </>
          )}
        </Card>
      ))}
      <Card title={location ? 'Location saved' : 'Where is the outlet?'}>
        <Text tone="muted">Be at the outlet when you tap this. Drivers are sent to this point.</Text>
        <Button busy={finding} icon={MapPin} label={location ? 'Update location' : 'Use my current location'} onPress={findPlace} tone="soft" />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Card>
      <Text size="caption" tone="muted">
        Opening hours start the same as {from.name}: {hoursSummary(from.openingHours)}. You can change them in the outlet's settings.
      </Text>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={sending} label="Send for approval" onPress={submit} />
    </Page>
  )
}
