import { useState } from 'react'
import type { ReactNode } from 'react'
import { genders, ownedSalonSchema, salonInputSchema } from '@shared/contracts/beauty'
import type { OwnedSalonDto, SalonInput } from '@shared/contracts/beauty'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../../api'
import { locate } from '../../location'
import { Box, Button, Choices, Heading, Input, Page, Strong, Text } from '../../ui'
import { messageOf } from '../../useLoad'
import { salonPath } from './data'
import { fromForm, servesNames, toForm } from './model'
import { HoursEditor, problemsIn } from './parts'

const fields = [
  ['name', 'Salon name', {}],
  ['ownerName', 'Owner name', { autoComplete: 'name' }],
  ['phone', 'Phone for customers', { keyboardType: 'phone-pad', maxLength: 10 }],
  ['addressLine', 'Shop number, building and street', {}],
  ['area', 'Area (optional)', {}],
  ['city', 'City', {}],
  ['state', 'State', {}],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
  ['gstNumber', 'GST number (optional)', { autoCapitalize: 'characters', maxLength: 15 }],
] as const
type Name = (typeof fields)[number][0]

/** Registers a salon, or corrects one that is not approved yet. An admin looks at it before customers see it. */
export function SalonForm({ user, salon, onDone, onBack, children }: {
  user: { phone: string; name: string }
  salon?: OwnedSalonDto | undefined
  onDone: (id: string) => Promise<void>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: salon?.addressLine ?? '',
    area: salon?.area ?? '',
    city: salon?.city ?? '',
    gstNumber: salon?.gstNumber ?? '',
    name: salon?.name ?? '',
    ownerName: salon?.ownerName ?? user.name,
    phone: salon?.phone ?? user.phone,
    pincode: salon?.pincode ?? '',
    state: salon?.state ?? '',
  })
  const [serves, setServes] = useState<SalonInput['serves']>(salon?.serves ?? 'all')
  const [description, setDescription] = useState(salon?.description ?? '')
  const [photo, setPhoto] = useState(salon?.photos[0] ?? '')
  const [hours, setHours] = useState(() => toForm(salon?.hours))
  const [location, setLocation] = useState(salon?.location)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'place' | 'save'>()

  const findPlace = async () => {
    setBusy('place')
    try {
      setLocation(await locate())
      setErrors((now) => ({ ...now, location: '' }))
    } catch (e) {
      setErrors((now) => ({ ...now, location: messageOf(e) }))
    }
    setBusy(undefined)
  }

  const send = async () => {
    const photos = photo.trim() ? [photo.trim(), ...(salon?.photos.slice(1) ?? [])] : (salon?.photos.slice(1) ?? [])
    const checked = salonInputSchema.safeParse({ ...values, description, hours: fromForm(hours), location, photos, serves })
    if (!checked.success) {
      const found = problemsIn(checked.error)
      return setErrors({ ...found, ...(location ? {} : { location: 'Tap "Use my current location" first.' }), all: 'Please correct the fields above.' })
    }
    setBusy('save')
    setErrors({})
    try {
      const saved = await api(salon ? salonPath(salon.id) : '/beauty/partner/salons', ownedSalonSchema, { body: checked.data, method: salon ? 'PUT' : 'POST' })
      await onDone(saved.id)
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
    }
    setBusy(undefined)
  }

  return (
    <Page onBack={onBack} title={salon ? 'Salon details' : 'Register your salon'}>
      {!salon && <Text tone="muted">Tell us about your salon. An admin checks it, and then customers can book with you.</Text>}
      {fields.map(([name, label, props]) => (
        <Input error={errors[name]} key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} />
      ))}
      <Choices label="Who do you serve?" onPress={setServes} options={genders.map((one) => [one, servesNames[one]] as const)} value={serves} />
      <Input error={errors.description} label="About the salon (optional)" maxLength={500} multiline onChangeText={setDescription} value={description} />
      <Input autoCapitalize="none" error={errors['photos.0'] ? 'The photo link must start with https://' : undefined} keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} onChangeText={setPhoto} value={photo} />
      <Box>
        <Strong>{location ? 'Location saved' : 'Where is the salon?'}</Strong>
        <Text tone="muted">Be at the salon when you tap this. Customers nearby find you by it.</Text>
        <Button busy={busy === 'place'} disabled={busy !== undefined} label={location ? 'Update location' : 'Use my current location'} onPress={() => void findPlace()} tone="soft" />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Box>
      <Heading>Opening hours</Heading>
      <HoursEditor errors={errors} form={hours} onChange={setHours} />
      {errors.hours ? <Text tone="danger">{errors.hours}</Text> : null}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy === 'save'} disabled={busy !== undefined} label={salon ? 'Send again' : 'Submit for approval'} onPress={() => void send()} />
      {children}
    </Page>
  )
}
