import { useState } from 'react'
import type { ReactNode } from 'react'
import { ownedPlaceSchema, placeInputSchema, placeKinds } from '@shared/contracts/healthcare'
import type { OwnedPlaceDto, PlaceKind } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { locate } from '../../location'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Choices, Heading, Input, Page, Strong, Text } from '../../ui'
import { fromForm, toForm } from './model'
import { HoursEditor, Photos, problemsIn, useAct } from './parts'

const fields = [
  ['name', 'Name', {}],
  ['registrationNumber', 'Registration number of the clinic or hospital', { autoCapitalize: 'characters' }],
  ['phone', 'Phone for patients', { keyboardType: 'phone-pad', maxLength: 10 }],
  ['addressLine', 'Building and street', {}],
  ['area', 'Area (optional)', {}],
  ['city', 'City', {}],
  ['state', 'State', {}],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
  ['about', 'About (optional)', { maxLength: 500, multiline: true }],
] as const
type Name = (typeof fields)[number][0]
const kindNames: Record<PlaceKind, string> = { clinic: 'Clinic', hospital: 'Hospital' }

/** Registers a clinic or hospital, or corrects one that is not approved yet. */
export function PlaceForm({ user, place, onDone, onBack, children }: {
  user: PartnerModuleProps['user']
  place?: OwnedPlaceDto | undefined
  onDone: (id: string) => Promise<void>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const { act, busy } = useAct()
  const [kind, setKind] = useState<PlaceKind>(place?.kind ?? 'clinic')
  const [values, setValues] = useState<Record<Name, string>>({
    about: place?.about ?? '', addressLine: place?.addressLine ?? '', area: place?.area ?? '', city: place?.city ?? '', name: place?.name ?? '',
    phone: place?.phone ?? user.phone, pincode: place?.pincode ?? '', registrationNumber: place?.registrationNumber ?? '', state: place?.state ?? '',
  })
  const [photos, setPhotos] = useState(place?.photos ?? [])
  const [hours, setHours] = useState(() => toForm(place?.hours))
  const [location, setLocation] = useState(place?.location)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const send = () => {
    const checked = placeInputSchema.safeParse({ ...values, hours: fromForm(hours), kind, location, photos })
    if (!checked.success) return setErrors({ ...problemsIn(checked.error), ...(location ? {} : { location: 'Tap "Use my current location" first.' }), all: 'Please correct the fields above.' })
    setErrors({})
    void act(async () => {
      const saved = await api(`/healthcare/partner/places${place ? `/${place.id}` : ''}`, ownedPlaceSchema, { body: checked.data, method: place ? 'PUT' : 'POST' })
      await onDone(saved.id)
    })
  }
  return (
    <Page
      bar={
        <>
          {errors.all ? <Text size="caption" tone="danger">{errors.all}</Text> : null}
          <Button busy={busy} label={place ? 'Send again' : 'Submit for approval'} onPress={send} />
        </>
      }
      onBack={onBack}
      title={place ? 'Clinic details' : 'Register your clinic'}
    >
      <Choices label="What is it?" onPress={setKind} options={placeKinds.map((one) => [one, kindNames[one]] as const)} value={kind} />
      {fields.map(([name, label, props]) => (
        <Input error={errors[name]} key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} />
      ))}
      <Photos label="Photos of the clinic (optional)" list={photos} max={10} onChange={setPhotos} />
      <Box>
        <Strong>{location ? 'Location saved' : 'Where is it?'}</Strong>
        <Text tone="muted">Be at the clinic when you tap this. Patients nearby find you by it.</Text>
        <Button busy={busy} label={location ? 'Update location' : 'Use my current location'} onPress={() => void act(async () => setLocation(await locate()))} tone="soft" />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Box>
      <Heading>Opening hours</Heading>
      <HoursEditor errors={errors} form={hours} onChange={setHours} />
      {children}
    </Page>
  )
}
