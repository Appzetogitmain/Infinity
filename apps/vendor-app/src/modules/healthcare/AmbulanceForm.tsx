import { useState } from 'react'
import { ambulanceInputSchema, ambulanceKindNames, ambulanceKinds, ownedAmbulanceSchema } from '@shared/contracts/healthcare'
import type { AmbulanceKind, OwnedAmbulanceDto } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { Box, Button, Choices, Input, Page, Text } from '../../ui'
import { wholeNumber } from './model'
import { problemsIn, ToggleRow, useAct } from './parts'

const fields = [
  ['phone', 'Phone that is always answered', { keyboardType: 'phone-pad', maxLength: 10 }],
  ['registrationNumber', 'Registration number of the vehicle', { autoCapitalize: 'characters', maxLength: 30 }],
  ['radiusKm', 'How far it comes (km)', { keyboardType: 'number-pad', maxLength: 3 }],
  ['fareNote', 'Price in words (optional)', { maxLength: 200 }],
] as const
type Name = (typeof fields)[number][0]

/** Adds or changes an ambulance. An admin checks it before patients see its number. */
export function AmbulanceForm({ placeId, phone, ambulance, onDone, onBack }: {
  placeId: string
  /** Of the clinic, as a first suggestion. */
  phone: string
  ambulance?: OwnedAmbulanceDto | undefined
  onDone: () => Promise<void>
  onBack: () => void
}) {
  const { act, busy } = useAct()
  const [kind, setKind] = useState<AmbulanceKind>(ambulance?.kind ?? 'basic')
  const [values, setValues] = useState<Record<Name, string>>({
    fareNote: ambulance?.fareNote ?? '', phone: ambulance?.phone ?? phone, radiusKm: String(ambulance?.radiusKm ?? 15), registrationNumber: ambulance?.registrationNumber ?? '',
  })
  const [isDayAndNight, setDayAndNight] = useState(ambulance?.isDayAndNight ?? false)
  const [isActive, setActive] = useState(ambulance?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const send = () => {
    const checked = ambulanceInputSchema.safeParse({ ...values, isActive, isDayAndNight, kind, radiusKm: wholeNumber(values.radiusKm) })
    if (!checked.success) {
      const found = problemsIn(checked.error)
      return setErrors({ ...found, ...(found.radiusKm ? { radiusKm: 'Enter 1 to 100 km.' } : {}), all: 'Please correct the fields above.' })
    }
    setErrors({})
    void act(async () => {
      await api(`/healthcare/partner/places/${placeId}/ambulances${ambulance ? `/${ambulance.id}` : ''}`, ownedAmbulanceSchema, { body: checked.data, method: ambulance ? 'PUT' : 'POST' })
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
      title={ambulance ? 'Ambulance' : 'Add an ambulance'}
    >
      {ambulance?.status === 'rejected' && <Box alert><Text tone="danger">{ambulance.rejectionReason}</Text></Box>}
      <Text tone="muted">Patients call this number themselves; the app books nothing. An admin checks a new number, kind or vehicle, and the ambulance is hidden until then.</Text>
      <Choices label="What is it?" onPress={setKind} options={ambulanceKinds.map((one) => [one, ambulanceKindNames[one]] as const)} value={kind} />
      {fields.map(([name, label, props]) => (
        <Input error={errors[name]} key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} />
      ))}
      <Box>
        <ToggleRow note="Off: only during your opening hours." onChange={setDayAndNight} title="Comes day and night" value={isDayAndNight} />
        <ToggleRow note="Off: patients do not see it, for example while it is repaired." onChange={setActive} title="In service" value={isActive} />
      </Box>
    </Page>
  )
}
