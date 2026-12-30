import { useCallback, useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { ownRecordSchema, recordInputSchema, recordKindNames, recordKinds, recordLogSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto, OwnRecordDto, RecordKind } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { dateOf, showDay, showWhen } from './model'
import { Button, Chip, Chips, Failed, Field, Header, Loading, Notice, Option, TextLink, Words, box, text, useAction } from './parts'
import { canPickPhoto, choosePhoto, openRecord, sendRecord } from './recordFile'
import { useHealthcare } from './store'

const list = z.array(ownRecordSchema)
const fetchRecords = () => api('/healthcare/records', list)
const actions = { add: 'Added', open: 'Opened', share: 'Shared with', unshare: 'Stopped sharing with' } as const

/** The medical records of the customer. With an appointment, they can be shared with its clinic. */
export function RecordsPage({ appointment, onBack }: { appointment?: AppointmentDto | undefined; onBack?: () => void }) {
  const { back } = useHealthcare()
  const { data, error, reload } = useLoad(fetchRecords)
  const [isAdding, setAdding] = useState(false)
  return (
    <>
      <Header onBack={isAdding ? () => setAdding(false) : (onBack ?? back)} title={isAdding ? 'Add a record' : appointment ? 'Share medical records' : 'My medical records'} />
      {isAdding ? <AddRecord onDone={async () => { await reload(); setAdding(false) }} />
      : !data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      : (
        <ScrollView contentContainerStyle={box.content}>
          <Words>Records are encrypted. Only you can open them, and the clinics you share one with, until 7 days after the appointment.</Words>
          {canPickPhoto && <Button label="Add a record" onPress={() => setAdding(true)} />}
          {data.length === 0 && <Notice body="Keep photos of prescriptions and reports here." title="No records yet" />}
          {data.map((record) => <RecordCard appointment={appointment} key={record.id} onChange={reload} record={record} />)}
        </ScrollView>
      )}
    </>
  )
}

function RecordCard({ record, appointment, onChange }: { record: OwnRecordDto; appointment: AppointmentDto | undefined; onChange: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const [today] = useState(() => dateOf(Date.now()))
  const [showLog, setShowLog] = useState(false)
  const { id, shares } = record
  const isShared = shares.some(({ appointmentId }) => appointmentId === appointment?.id)
  const change = (action: () => Promise<unknown>) => void run(async () => { await action(); await onChange() })
  const share = (appointmentId: string) => change(() => api(`/healthcare/records/${id}/shares`, z.null(), { body: { appointmentId }, method: 'POST' }))
  const stop = (appointmentId: string) => change(() => api(`/healthcare/records/${id}/shares/${appointmentId}`, z.null(), { method: 'DELETE' }))
  const remove = () =>
    Alert.alert('Delete this record?', 'It is deleted for you and for every clinic you shared it with. This cannot be undone.', [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => change(() => api(`/healthcare/records/${id}`, z.null(), { method: 'DELETE' })), style: 'destructive', text: 'Delete' },
    ])
  return (
    <View style={box.card}>
      <Words style={text.strong}>{record.title}</Words>
      <Words>{recordKindNames[record.kind]} of {record.patientName}, added {showDay(dateOf(record.createdAt), today)}</Words>
      {shares.map(({ appointmentId, placeName, until }) => (
        <View key={appointmentId} style={box.between}>
          <View style={box.fill}><Words style={text.small}>{placeName} can open it until {showDay(dateOf(until), today)}</Words></View>
          <TextLink label="Stop" onPress={() => stop(appointmentId)} />
        </View>
      ))}
      {appointment && !isShared && <Button busy={busy} label={`Share with ${appointment.place.name}`} onPress={() => share(appointment.id)} />}
      <View style={box.between}>
        <TextLink label="Open" onPress={() => void run(() => openRecord(id))} />
        <TextLink label={showLog ? 'Hide who opened it' : 'Who opened it'} onPress={() => setShowLog(!showLog)} />
        <TextLink label="Delete" onPress={remove} />
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {showLog && <Log id={id} today={today} />}
    </View>
  )
}

function Log({ id, today }: { id: string; today: string }) {
  const { data, error, reload } = useLoad(useCallback(() => api(`/healthcare/records/${id}/log`, recordLogSchema), [id]))
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  return <>{data.map(({ action, at, by, place }, i) => <Words key={i} style={text.small}>{showWhen(at, today)}: {[actions[action], place].filter(Boolean).join(' ')} {action === 'open' ? `by ${by}` : ''}</Words>)}</>
}

function AddRecord({ onDone }: { onDone: () => Promise<void> }) {
  const { user } = useHealthcare()
  const { busy, error, run } = useAction()
  const [title, setTitle] = useState('')
  const [patientName, setPatientName] = useState(user.name)
  const [kind, setKind] = useState<RecordKind>('report')
  const [photo, setPhoto] = useState('')
  const [agrees, setAgrees] = useState(false)
  const pick = (camera: boolean) => void run(async () => setPhoto((await choosePhoto(camera)) || photo))
  const save = () =>
    run(async () => {
      const checked = recordInputSchema.safeParse({ consent: agrees ? 'yes' : 'no', kind, patientName, title })
      if (!checked.success) throw new Error(checked.error.issues[0]!.message)
      if (!photo) throw new Error('Take or choose a photo first.')
      await sendRecord(photo, checked.data, user)
      await onDone()
    })
  return (
    <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
      <Field label="Name of the record, such as Blood test" maxLength={100} onChangeText={setTitle} value={title} />
      <Field label="Patient" maxLength={80} onChangeText={setPatientName} value={patientName} />
      <Chips>{recordKinds.map((one) => <Chip key={one} label={recordKindNames[one]} on={one === kind} onPress={() => setKind(one)} />)}</Chips>
      <View style={box.card}>
        <Words style={text.strong}>{photo ? 'Photo added' : 'Photo of the record'}</Words>
        <Button busy={busy} label="Take a photo" onPress={() => pick(true)} tone="plain" />
        <Button busy={busy} label="Choose from the gallery" onPress={() => pick(false)} tone="plain" />
      </View>
      <Option label="I agree that Infinity keeps this medical record for me, encrypted, until I delete it." on={agrees} onPress={() => setAgrees(!agrees)} role="checkbox" />
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} disabled={!agrees || !photo} label="Save the record" onPress={() => void save()} />
    </ScrollView>
  )
}
