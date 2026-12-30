import { useState } from 'react'
import { needsRegistration, offerInputSchema, offerKindNames, offerKinds, ownedOfferSchema } from '@shared/contracts/healthcare'
import type { OfferKind, OwnedOfferDto } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { Box, Button, Choices, Input, Page, Text } from '../../ui'
import { toPaise, wholeNumber } from './model'
import { problemsIn, ToggleRow, useAct } from './parts'

type Name = 'name' | 'pricePaise' | 'minutes' | 'capacity' | 'radiusKm' | 'travelMinutes' | 'council' | 'registrationNumber' | 'tests' | 'preparation' | 'about'
const fields: readonly (readonly [Name, string, object, ((kind: OfferKind) => boolean)?])[] = [
  ['name', 'Name, such as Nurse visit for injections', {}],
  ['council', 'Council or body that registered the professional or laboratory', {}, needsRegistration],
  ['registrationNumber', 'Registration number', { autoCapitalize: 'characters' }, needsRegistration],
  ['pricePaise', 'Price (₹)', { keyboardType: 'decimal-pad', maxLength: 9 }],
  ['minutes', 'Minutes it takes. A day of 12 hours is 720', { keyboardType: 'number-pad', maxLength: 3 }],
  ['capacity', 'How many patients at the same time', { keyboardType: 'number-pad', maxLength: 2 }],
  ['radiusKm', 'How far you come (km)', { keyboardType: 'number-pad', maxLength: 2 }, (kind) => kind !== 'checkup'],
  ['travelMinutes', 'Minutes for the way to the next patient', { keyboardType: 'number-pad', maxLength: 3 }, (kind) => kind !== 'checkup'],
  ['tests', 'Tests, one on each line', { multiline: true }, (kind) => kind === 'checkup'],
  ['preparation', 'What the patient does before (optional)', { maxLength: 500, multiline: true }],
  ['about', 'About (optional)', { maxLength: 1000, multiline: true }],
]
const numbers: Partial<Record<Name, string>> = {
  capacity: 'Enter 1 to 50.', minutes: 'Enter 10 to 720 minutes.', pricePaise: 'Enter the price.', radiusKm: 'Enter 1 to 50 km.', travelMinutes: 'Enter 0 to 180 minutes.',
}

/** Adds or changes care at home or a check-up package. An admin checks it before patients see it. */
export function OfferForm({ placeId, offer, onDone, onBack }: { placeId: string; offer?: OwnedOfferDto | undefined; onDone: () => Promise<void>; onBack: () => void }) {
  const { act, busy } = useAct()
  const [kind, setKind] = useState<OfferKind>(offer?.kind ?? 'nurse')
  const [values, setValues] = useState<Record<Name, string>>({
    about: offer?.about ?? '', capacity: String(offer?.capacity ?? 1), council: offer?.council ?? '', minutes: String(offer?.minutes ?? 60), name: offer?.name ?? '',
    preparation: offer?.preparation ?? '', pricePaise: offer ? String(offer.pricePaise / 100) : '', radiusKm: String(offer?.radiusKm ?? 10),
    registrationNumber: offer?.registrationNumber ?? '', tests: offer?.tests.join('\n') ?? '', travelMinutes: String(offer?.travelMinutes ?? 30),
  })
  const [isActive, setActive] = useState(offer?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const isCheckup = kind === 'checkup'

  const send = () => {
    const checked = offerInputSchema.safeParse({
      ...values, capacity: wholeNumber(values.capacity), isActive, kind, minutes: wholeNumber(values.minutes), pricePaise: toPaise(values.pricePaise),
      // A field that is hidden for this kind must not stop the form.
      radiusKm: isCheckup ? 10 : wholeNumber(values.radiusKm), travelMinutes: isCheckup ? 0 : wholeNumber(values.travelMinutes),
      tests: isCheckup ? values.tests.split('\n').map((one) => one.trim()).filter(Boolean) : [],
      ...(needsRegistration(kind) ? {} : { council: '', registrationNumber: '' }),
    })
    if (!checked.success) {
      const found = problemsIn(checked.error)
      for (const [name, message] of Object.entries(numbers)) if (found[name]) found[name] = message
      const test = Object.entries(found).find(([path]) => path.startsWith('tests.'))?.[1]
      return setErrors({ ...found, ...(test ? { tests: test } : {}), all: 'Please correct the fields above.' })
    }
    setErrors({})
    void act(async () => {
      await api(`/healthcare/partner/places/${placeId}/offers${offer ? `/${offer.id}` : ''}`, ownedOfferSchema, { body: checked.data, method: offer ? 'PUT' : 'POST' })
      await onDone()
    }, 'Saved.')
  }
  return (
    <Page
      bar={
        <>
          {errors.all ? <Text size="caption" tone="danger">{errors.all}</Text> : null}
          <Button busy={busy} label="Save" onPress={send} />
        </>
      }
      onBack={onBack}
      title={offer ? offer.name : 'Add a service'}
    >
      {offer?.status === 'rejected' && <Box alert><Text tone="danger">{offer.rejectionReason}</Text></Box>}
      <Text tone="muted">An admin checks it first. A new name, kind, registration or test is checked again, and the service is hidden until then.</Text>
      <Choices label="What is it?" onPress={setKind} options={offerKinds.map((one) => [one, offerKindNames[one]] as const)} value={kind} />
      {fields.filter(([, , , isFor]) => !isFor || isFor(kind)).map(([name, label, props]) => (
        <Input error={errors[name]} key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} />
      ))}
      <Box>
        <ToggleRow note="Off: patients do not see it. Booked appointments stay." onChange={setActive} title="Takes bookings" value={isActive} />
      </Box>
      <Text size="caption" tone="muted">
        {isCheckup ? 'Patients come to your clinic during the opening hours.' : 'A visit starts during the opening hours of the clinic. It may end later.'}
      </Text>
    </Page>
  )
}
