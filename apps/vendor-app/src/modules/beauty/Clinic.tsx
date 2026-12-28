import { useState } from 'react'
import { clinicInputSchema, ownedSalonSchema } from '@shared/contracts/beauty'
import type { OwnedSalonDto } from '@shared/contracts/beauty'
import { api } from '../../api'
import { Box, Input, Page, Strong, Text } from '../../ui'
import { salonPath } from './data'
import { SaveBar } from './look'
import { maskDate } from './model'
import { problemsIn, useAct } from './parts'

const fields = [
  ['licenceNumber', 'Licence number', 60],
  ['practitioner', 'Responsible doctor or practitioner', 80],
  ['qualification', 'Their qualification', 120],
  ['registrationNumber', 'Their registration number', 60],
] as const
const words = {
  '': 'Laser can only be offered with a licence. An admin checks it before customers can book.',
  approved: 'Your licence is approved. If you change it, it is checked again and laser cannot be booked until then.',
  pending: 'We are checking your licence. Laser cannot be booked until then.',
  rejected: 'Please correct your licence and send it again.',
} as const

/** The licence that is needed for laser. */
export function ClinicPage({ salon, onBack, onDone }: { salon: OwnedSalonDto; onBack: () => void; onDone: () => Promise<void> }) {
  const { act, busy } = useAct()
  const [values, setValues] = useState(
    salon.clinic ?? { document: '', licenceNumber: '', licenceUntil: '', practitioner: '', qualification: '', registrationNumber: '' }
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (part: Partial<typeof values>) => setValues((now) => ({ ...now, ...part }))
  const send = async () => {
    const checked = clinicInputSchema.safeParse({ ...values, document: values.document.trim() })
    if (!checked.success) return setErrors(problemsIn(checked.error))
    setErrors({})
    await act(async () => {
      await api(`${salonPath(salon.id)}/clinic`, ownedSalonSchema, { body: checked.data, method: 'PUT' })
      await onDone()
    }, 'Sent. We will check it.')
  }
  return (
    <Page bar={<SaveBar busy={busy} label="Send for checking" onPress={() => void send()} />} onBack={onBack} title="Clinic licence">
      <Box alert={salon.clinicStatus === 'rejected'}>
        <Strong>{words[salon.clinicStatus]}</Strong>
        {salon.clinicReason ? <Text tone="danger">{salon.clinicReason}</Text> : null}
      </Box>
      {fields.map(([name, label, maxLength]) => (
        <Input error={errors[name]} key={name} label={label} maxLength={maxLength} onChangeText={(text) => set({ [name]: text })} value={values[name]} />
      ))}
      <Input error={errors.licenceUntil && 'Type it as 2027-12-31.'} keyboardType="number-pad" label="Licence valid until (year-month-day)" maxLength={10} onChangeText={(text) => set({ licenceUntil: maskDate(text) })} placeholder="2027-12-31" value={values.licenceUntil} />
      <Input autoCapitalize="none" error={errors.document && 'The link must start with https://'} keyboardType="url" label="Link to a photo of the licence (optional)" maxLength={500} onChangeText={(document) => set({ document })} value={values.document} />
    </Page>
  )
}
