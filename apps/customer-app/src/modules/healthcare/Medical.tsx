import { useCallback, useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { recordLinkSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto } from '@shared/contracts/healthcare'
import { howToTake, intakeInputSchema, intakeSchema, prescriptionSchema } from '@shared/contracts/healthcare/medical'
import type { IntakeDto } from '@shared/contracts/healthcare/medical'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { dateOf, showDay } from './model'
import { Button, Failed, Field, Header, Loading, Notice, Option, TextLink, Words, box, text, useAction } from './parts'
import { openPath } from './recordFile'
import { useHealthcare } from './store'

export const noIntake: IntakeDto = { allergies: '', conditions: '', medicines: '', problem: '', since: '' }
const questions: readonly (readonly [keyof IntakeDto, string, number])[] = [
  ['problem', 'What is the problem?', 2000],
  ['since', 'Since when? Such as 3 days', 60],
  ['allergies', 'Allergies, also to medicines (optional)', 300],
  ['conditions', 'Other conditions, such as sugar, BP or pregnancy (optional)', 500],
  ['medicines', 'Medicines you take now (optional)', 500],
]

/** What the patient tells the doctor. The clinic reads it, so the customer has to agree. */
export function IntakeFields({ value, agrees, onChange, onAgree }: { value: IntakeDto; agrees: boolean; onChange: (value: IntakeDto) => void; onAgree: (agrees: boolean) => void }) {
  return (
    <>
      {questions.map(([name, label, maxLength]) => (
        <Field key={name} label={label} maxLength={maxLength} multiline={name !== 'since'} onChangeText={(typed) => onChange({ ...value, [name]: typed })} value={value[name]} />
      ))}
      <Option label="I agree that Infinity keeps this, encrypted, and that only this clinic can read it, until 7 days after the visit." on={agrees} onPress={() => onAgree(!agrees)} role="checkbox" />
    </>
  )
}
export const isEmptyIntake = (value: IntakeDto) => Object.values(value).every((one) => one.trim() === '')
/** Throws the reason in words when something is missing. */
export function checkIntake(value: IntakeDto, agrees: boolean) {
  const checked = intakeInputSchema.safeParse({ ...value, consent: agrees ? 'yes' : 'no' })
  if (!checked.success) throw new Error(checked.error.issues[0]!.message)
  return checked.data
}
export const sendIntake = (id: string, body: z.infer<typeof intakeInputSchema>) => api(`/healthcare/appointments/${id}/intake`, intakeSchema, { body, method: 'PUT' })

/** Adds, changes or deletes it after the booking. */
export function IntakePage({ appointment: { id, place } }: { appointment: AppointmentDto }) {
  const { back } = useHealthcare()
  const { data, error, reload } = useLoad(useCallback(() => api(`/healthcare/appointments/${id}/intake`, intakeSchema.nullable()), [id]))
  return (
    <>
      <Header onBack={back} title="Tell the doctor" />
      {data === undefined ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : <IntakeForm id={id} placeName={place.name} saved={data} />}
    </>
  )
}
function IntakeForm({ id, placeName, saved }: { id: string; placeName: string; saved: IntakeDto | null }) {
  const { back } = useHealthcare()
  const { busy, error, run } = useAction()
  const [value, setValue] = useState(saved ?? noIntake)
  const [agrees, setAgrees] = useState(false)
  const save = () =>
    run(async () => {
      await sendIntake(id, checkIntake(value, agrees))
      back()
    })
  const remove = () =>
    Alert.alert('Delete these details?', 'The clinic can no longer read them.', [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => void run(async () => { await api(`/healthcare/appointments/${id}/intake`, z.null(), { method: 'DELETE' }); back() }), style: 'destructive', text: 'Delete' },
    ])
  return (
    <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
      <Words>For {placeName}. In an emergency do not wait for an answer: call 112 or 108.</Words>
      <IntakeFields agrees={agrees} onAgree={setAgrees} onChange={setValue} value={value} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} disabled={!agrees} label="Save" onPress={() => void save()} />
      {saved && <TextLink label="Delete these details" onPress={remove} />}
    </ScrollView>
  )
}

export function PrescriptionPage({ appointment: { id } }: { appointment: AppointmentDto }) {
  const { back } = useHealthcare()
  const { busy, error: problem, run } = useAction()
  const [today] = useState(() => dateOf(Date.now()))
  const { data, error, reload } = useLoad(useCallback(() => api(`/healthcare/appointments/${id}/prescription`, prescriptionSchema.nullable()), [id]))
  const print = () => void run(async () => openPath((await api(`/healthcare/appointments/${id}/prescription/link`, recordLinkSchema, { method: 'POST' })).path))
  return (
    <>
      <Header onBack={back} title="Prescription" />
      {data === undefined ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      : data === null ? <Notice body="The doctor has not written one for this visit." title="No prescription yet" />
      : (
        <ScrollView contentContainerStyle={box.content}>
          <View style={box.card}>
            <Words style={text.strong}>{data.doctor.name}</Words>
            <Words>{data.doctor.qualification}</Words>
            <Words style={text.small}>{data.doctor.council}, registration {data.doctor.registrationNumber}</Words>
            <Words style={text.small}>{data.place.name}, visit {showDay(dateOf(data.visitAt), today)}</Words>
            <Words>For {data.patient.name}, {data.patient.age} years</Words>
          </View>
          <Part title="Diagnosis"><Words>{data.diagnosis}</Words></Part>
          {data.medicines.length > 0 && (
            <Part title="Medicines">
              {data.medicines.map((medicine, i) => (
                <View key={i}>
                  <Words style={text.strong}>{medicine.name}, {medicine.dose}</Words>
                  <Words>{howToTake(medicine)}</Words>
                  {medicine.note !== '' && <Words style={text.small}>{medicine.note}</Words>}
                </View>
              ))}
            </Part>
          )}
          {data.tests.length > 0 && <Part title="Tests">{data.tests.map((test, i) => <Words key={i}>{test}</Words>)}</Part>}
          {data.advice !== '' && <Part title="Advice"><Words>{data.advice}</Words></Part>}
          {data.followUpOn && <Part title="Come again"><Words>{showDay(data.followUpOn, today)}</Words></Part>}
          {problem !== '' && <Words style={text.error}>{problem}</Words>}
          <Button busy={busy} label="Print or save as PDF" onPress={print} />
          <Words style={text.small}>It opens in your browser. Choose Print there, then Save as PDF. The link works for two minutes.</Words>
        </ScrollView>
      )}
    </>
  )
}
const Part = ({ title, children }: { title: string; children: React.ReactNode }) => <View style={box.card}><Words style={text.strong}>{title}</Words>{children}</View>
