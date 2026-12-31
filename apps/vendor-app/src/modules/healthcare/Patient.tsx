import { useCallback, useState } from 'react'
import { bookedForNames, genderNames } from '@shared/contracts/healthcare'
import type { AppointmentDto } from '@shared/contracts/healthcare'
import { foodNames, foods, howToTake, intakeLabels, medicineTimeNames, medicineTimes, patientFileSchema, prescriptionInputSchema } from '@shared/contracts/healthcare/medical'
import type { Food, MedicineTime, PatientFileDto, PrescriptionDto } from '@shared/contracts/healthcare/medical'
import { api } from '../../api'
import { Box, Button, Card, Choices, Failed, Heading, Input, Link, Loading, Page, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { customerNote, dateOf, showDate, wholeNumber } from './model'
import { problemsIn, ToggleRow, useAct, useBack } from './parts'

const pathOf = (one: AppointmentDto) => `/healthcare/partner/places/${one.place.id}/appointments/${one.id}`

/** What the patient told, the prescription, and earlier visits. Every opening is in the log of the server. */
export function PatientPage({ one, onBack }: { one: AppointmentDto; onBack: () => void }) {
  const { data, error, reload } = useLoad(useCallback(() => api(`${pathOf(one)}/patient`, patientFileSchema), [one]))
  const [isWriting, setWriting] = useState(false)
  const close = useCallback(() => setWriting(false), [])
  useBack(isWriting ? close : onBack)
  if (isWriting && data) return <PrescriptionForm before={data.prescription} onBack={close} onDone={async () => { await reload(); close() }} one={one} />
  const { patient } = one
  return (
    <Page onBack={onBack} onRefresh={reload} title={patient.name}>
      <Box>
        <Strong>{[`${patient.age} years`, patient.gender && genderNames[patient.gender]].filter(Boolean).join(', ')}</Strong>
        {patient.bookedFor && patient.bookedFor !== 'self' ? <Text tone="muted">Booked by somebody else: {bookedForNames[patient.bookedFor].toLowerCase()}</Text> : null}
        <Text tone="muted">{one.title}. {one.isFollowUp ? 'Follow-up visit' : 'First visit'}</Text>
        {one.customer ? <Text tone={one.customer.missed ? 'danger' : 'muted'}>{customerNote(one.customer)}</Text> : null}
      </Box>
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : <File data={data} onWrite={() => setWriting(true)} />}
    </Page>
  )
}

function File({ data: { intake, prescription, blocked, past }, onWrite }: { data: PatientFileDto; onWrite: () => void }) {
  return (
    <>
      <Card title="From the patient">
        {intake ? intakeLabels.map(([name, label]) => intake[name] !== '' && <Text key={name}>{label}: {intake[name]}</Text>) : <Text tone="muted">The patient has not written anything, or the time to read it is over.</Text>}
      </Card>
      <Card title="Prescription">
        {prescription ? <Written one={prescription} /> : <Text tone="muted">Not written yet.</Text>}
        {blocked ? <Text size="caption" tone="muted">{blocked}</Text> : <Button label={prescription ? 'Change the prescription' : 'Write a prescription'} onPress={onWrite} />}
      </Card>
      {past.length > 0 && <Heading>Earlier visits here</Heading>}
      {past.map((visit) => (
        <Box key={visit.id}>
          <Strong>{showDate(dateOf(visit.startAt))}, {visit.title}</Strong>
          {visit.prescription ? <Written one={visit.prescription} /> : <Text tone="muted">No prescription.</Text>}
        </Box>
      ))}
    </>
  )
}

const Written = ({ one }: { one: PrescriptionDto }) => (
  <>
    <Text>Diagnosis: {one.diagnosis}</Text>
    {one.medicines.map((medicine, i) => <Text key={i}>{i + 1}. {medicine.name}, {medicine.dose}. {howToTake(medicine)}{medicine.note ? `. ${medicine.note}` : ''}</Text>)}
    {one.tests.length > 0 ? <Text>Tests: {one.tests.join(', ')}</Text> : null}
    {one.advice ? <Text>Advice: {one.advice}</Text> : null}
    {one.followUpOn ? <Text>Come again on {showDate(one.followUpOn)}</Text> : null}
  </>
)

type Row = { key: number; name: string; dose: string; times: MedicineTime[]; food: Food; days: string; note: string }
const newRow = (key: number): Row => ({ days: '5', dose: '', food: 'after', key, name: '', note: '', times: [] })

function PrescriptionForm({ one, before, onBack, onDone }: { one: AppointmentDto; before: PrescriptionDto | null; onBack: () => void; onDone: () => Promise<void> }) {
  const { act, busy } = useAct()
  const [diagnosis, setDiagnosis] = useState(before?.diagnosis ?? '')
  const [rows, setRows] = useState<Row[]>(() => before?.medicines.map((medicine, key) => ({ ...medicine, days: String(medicine.days), key })) ?? [newRow(0)])
  const [tests, setTests] = useState(before?.tests.join('\n') ?? '')
  const [advice, setAdvice] = useState(before?.advice ?? '')
  const [followUp, setFollowUp] = useState(before?.followUpDays ? String(before.followUpDays) : '')
  const [isApproved, setApproved] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const change = (key: number, next: Partial<Row>) => setRows((now) => now.map((row) => (row.key === key ? { ...row, ...next } : row)))
  // A row that nobody filled in is left out, so the numbers in the errors are those of `used`.
  const used = rows.filter(({ name, dose, note }) => name.trim() || dose.trim() || note.trim())

  const save = () => {
    const checked = prescriptionInputSchema.safeParse({
      advice, approved: isApproved ? 'yes' : 'no', diagnosis, followUpDays: followUp.trim() ? wholeNumber(followUp) : null,
      medicines: used.map(({ days, dose, food, name, note, times }) => ({ days: wholeNumber(days), dose, food, name, note, times })),
      tests: tests.split('\n').map((test) => test.trim()).filter(Boolean),
    })
    if (!checked.success) {
      const found = problemsIn(checked.error)
      const test = Object.entries(found).find(([path]) => path.startsWith('tests'))?.[1]
      return setErrors({ ...found, ...(test ? { tests: test } : {}), all: found.approved ?? 'Please correct the fields above.' })
    }
    setErrors({})
    void act(async () => {
      await api(`${pathOf(one)}/prescription`, patientFileSchema, { body: checked.data, method: 'PUT' })
      await onDone()
    }, 'Saved. The patient can see it now.')
  }
  /** The contract says NaN is not a number. The clinic needs other words. */
  const daysError = (path: string) => (errors[path] ? 'Enter 1 to 365 days.' : undefined)
  return (
    <Page
      bar={
        <>
          {errors.all ? <Text size="caption" tone="danger">{errors.all}</Text> : null}
          <Button busy={busy} disabled={!isApproved} label="Save and send to the patient" onPress={save} />
        </>
      }
      onBack={onBack}
      title={`For ${one.patient.name}`}
    >
      <Input error={errors.diagnosis} label="Diagnosis" maxLength={500} multiline onChangeText={setDiagnosis} value={diagnosis} />
      {rows.map((row, i) => {
        const at = `medicines.${used.indexOf(row)}`
        return (
          <Card action="Remove" key={row.key} onAction={() => setRows((now) => now.filter(({ key }) => key !== row.key))} title={`Medicine ${i + 1}`}>
            <Input error={errors[`${at}.name`]} label="Name" maxLength={120} onChangeText={(name) => change(row.key, { name })} value={row.name} />
            <Input error={errors[`${at}.dose`]} label="Dose, such as 500 mg, 1 tablet" maxLength={60} onChangeText={(dose) => change(row.key, { dose })} value={row.dose} />
            <Choices
              label="When? Choose none for only when needed"
              onPress={(time) => change(row.key, { times: row.times.includes(time) ? row.times.filter((other) => other !== time) : [...row.times, time] })}
              options={medicineTimes.map((time) => [time, medicineTimeNames[time]] as const)}
              value={row.times}
            />
            <Choices label="Food" onPress={(food) => change(row.key, { food })} options={foods.map((food) => [food, foodNames[food]] as const)} value={row.food} />
            <Input error={daysError(`${at}.days`)} keyboardType="number-pad" label="For how many days" maxLength={3} onChangeText={(days) => change(row.key, { days })} value={row.days} />
            <Input error={errors[`${at}.note`]} label="Note (optional)" maxLength={200} onChangeText={(note) => change(row.key, { note })} value={row.note} />
          </Card>
        )
      })}
      {rows.length < 30 && <Link label="Add a medicine" onPress={() => setRows((now) => [...now, newRow(Math.max(-1, ...now.map(({ key }) => key)) + 1)])} />}
      <Input error={errors.tests} label="Tests, one on each line (optional)" multiline onChangeText={setTests} value={tests} />
      <Input error={errors.advice} label="Advice (optional)" maxLength={2000} multiline onChangeText={setAdvice} value={advice} />
      <Input error={daysError('followUpDays')} keyboardType="number-pad" label="Come again after how many days (optional)" maxLength={3} onChangeText={setFollowUp} value={followUp} />
      <Box>
        <ToggleRow note="Only a registered doctor may prescribe. The name and registration number go on it." onChange={setApproved} title={`${one.title} has checked and approves this`} value={isApproved} />
      </Box>
    </Page>
  )
}
