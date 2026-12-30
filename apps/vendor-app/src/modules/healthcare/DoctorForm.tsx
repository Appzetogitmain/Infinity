import { useState } from 'react'
import { doctorInputSchema, modeNames, onlineModes, ownedDoctorSchema, specialties, specialtyNames } from '@shared/contracts/healthcare'
import type { OnlineMode, OwnedDoctorDto, Specialty } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { Box, Button, Choices, Input, Link, Page, Row, Text } from '../../ui'
import { addDays, dateOf, fromForm, showDay, toForm, toPaise, wholeNumber } from './model'
import { HoursEditor, Photos, problemsIn, ToggleRow, useAct } from './parts'

const fields = [
  ['name', 'Name', {}],
  ['qualification', 'Qualification, such as MBBS, MD', {}],
  ['council', 'Council that registered the doctor', {}],
  ['registrationNumber', 'Registration number', { autoCapitalize: 'characters' }],
  ['experienceYears', 'Years of experience', { keyboardType: 'number-pad', maxLength: 2 }],
  ['feePaise', 'Consultation fee (₹)', { keyboardType: 'decimal-pad', maxLength: 9 }],
  ['minutes', 'Minutes for one appointment', { keyboardType: 'number-pad', maxLength: 3 }],
  ['languages', 'Languages, with commas (optional)', {}],
  ['about', 'About (optional)', { maxLength: 500, multiline: true }],
] as const
type Name = (typeof fields)[number][0]
const numbers: Partial<Record<Name, string>> = { experienceYears: 'Enter the years, such as 5.', feePaise: 'Enter the fee, or 0 when it is free.', minutes: 'Enter 5 to 180 minutes.' }

/** Adds or changes a doctor. A new registration number is checked by an admin before patients see the doctor. */
export function DoctorForm({ placeId, doctor, onDone, onBack }: { placeId: string; doctor?: OwnedDoctorDto | undefined; onDone: () => Promise<void>; onBack: () => void }) {
  const { act, busy } = useAct()
  const [values, setValues] = useState<Record<Name, string>>({
    about: doctor?.about ?? '', council: doctor?.council ?? '', experienceYears: doctor ? String(doctor.experienceYears) : '',
    feePaise: doctor ? String(doctor.feePaise / 100) : '', languages: doctor?.languages.join(', ') ?? '', minutes: String(doctor?.minutes ?? 15),
    name: doctor?.name ?? '', qualification: doctor?.qualification ?? '', registrationNumber: doctor?.registrationNumber ?? '',
  })
  const [chosen, setChosen] = useState<Specialty[]>(doctor?.specialties ?? [])
  const [online, setOnline] = useState<OnlineMode[]>(doctor?.onlineModes ?? [])
  const [onlineFee, setOnlineFee] = useState(doctor?.onlineModes.length ? String(doctor.onlineFeePaise / 100) : '')
  const [photo, setPhoto] = useState(doctor?.photo ? [doctor.photo] : [])
  const [banner, setBanner] = useState(doctor?.banner ? [doctor.banner] : [])
  const [ownHours, setOwnHours] = useState(doctor?.hours != null)
  const [hours, setHours] = useState(() => toForm(doctor?.hours))
  const [daysOff, setDaysOff] = useState(doctor?.exceptions ?? [])
  const [isActive, setActive] = useState(doctor?.isActive ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [today] = useState(() => dateOf(Date.now()))

  const send = () => {
    const checked = doctorInputSchema.safeParse({
      ...values, banner: banner[0] ?? '', exceptions: daysOff.filter(({ date }) => date >= today), experienceYears: wholeNumber(values.experienceYears), feePaise: toPaise(values.feePaise),
      hours: ownHours ? fromForm(hours) : null, isActive, languages: values.languages.split(',').map((one) => one.trim()).filter(Boolean),
      minutes: wholeNumber(values.minutes), onlineFeePaise: online.length ? toPaise(onlineFee) : 0, onlineModes: online, photo: photo[0] ?? '', specialties: chosen,
    })
    if (!checked.success) {
      const found = problemsIn(checked.error)
      for (const [name, message] of Object.entries(numbers)) if (found[name]) found[name] = message
      if (found.onlineFeePaise) found.onlineFeePaise = 'Enter the fee, or 0 when it is free.'
      return setErrors({ ...found, all: 'Please correct the fields above.' })
    }
    setErrors({})
    void act(async () => {
      await api(`/healthcare/partner/places/${placeId}/doctors${doctor ? `/${doctor.id}` : ''}`, ownedDoctorSchema, { body: checked.data, method: doctor ? 'PUT' : 'POST' })
      await onDone()
    }, 'Saved.')
  }
  const toggle = (one: Specialty) => setChosen((now) => (now.includes(one) ? now.filter((other) => other !== one) : [...now, one]))
  const toggleDay = (date: string) =>
    setDaysOff((now) => (now.some((day) => day.date === date) ? now.filter((day) => day.date !== date) : [...now, { date, reason: '', slots: [] }]))

  return (
    <Page
      bar={
        <>
          {errors.all ? <Text size="caption" tone="danger">{errors.all}</Text> : null}
          <Button busy={busy} label="Save" onPress={send} />
        </>
      }
      onBack={onBack}
      title={doctor ? doctor.name : 'Add a doctor'}
    >
      {doctor?.status === 'rejected' && <Box alert><Text tone="danger">{doctor.rejectionReason}</Text></Box>}
      <Text tone="muted">An admin checks the registration first. A new name, qualification, council, number or specialty is checked again, and the doctor is hidden until then.</Text>
      {fields.map(([name, label, props]) => (
        <Input error={errors[name]} key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} />
      ))}
      <Choices label="Specialties, up to 4" onPress={toggle} options={specialties.map((one) => [one, specialtyNames[one]] as const)} value={chosen} />
      {errors.specialties ? <Text size="caption" tone="danger">{errors.specialties}</Text> : null}
      <Choices label="Consults online (optional)" onPress={(one) => setOnline((now) => (now.includes(one) ? now.filter((other) => other !== one) : [...now, one]))} options={onlineModes.map((one) => [one, modeNames[one]] as const)} value={online} />
      {online.length > 0 && (
        <>
          <Input error={errors.onlineFeePaise} keyboardType="decimal-pad" label="Fee online (₹)" maxLength={9} onChangeText={setOnlineFee} value={onlineFee} />
          <Text size="caption" tone="muted">Patients pay online first. Join the call or answer in the chat in this app. If nobody joins from your side, the patient gets the money back.</Text>
        </>
      )}
      <Box>
        <Photos label="Profile photo: a square one with the face in the middle" list={photo} max={1} onChange={setPhoto} />
      </Box>
      <Box>
        <Photos isWide label="Banner: a wide photo over the page of the doctor. Without one the photo of the clinic shows." list={banner} max={1} onChange={setBanner} />
      </Box>
      <Box>
        <ToggleRow note="Off: the opening hours of the clinic." onChange={setOwnHours} title="Own working hours" value={ownHours} />
        <ToggleRow note="Off: patients do not see this doctor. Booked appointments stay." onChange={setActive} title="Takes appointments" value={isActive} />
      </Box>
      {ownHours && <HoursEditor errors={errors} form={hours} onChange={setHours} />}
      <Choices label="Days off in the next two weeks" onPress={toggleDay} options={Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((date) => [date, showDay(date, today)] as const)} value={daysOff.filter(({ slots }) => !slots.length).map(({ date }) => date)} />
      <Row><Link label="Clear the days off" onPress={() => setDaysOff([])} /></Row>
      <Text size="caption" tone="muted">A day off takes no new appointments. Cancel the booked ones yourself, so the patients know.</Text>
    </Page>
  )
}
