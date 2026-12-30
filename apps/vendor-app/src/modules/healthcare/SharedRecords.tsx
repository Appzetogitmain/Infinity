import { useState } from 'react'
import { Linking } from 'react-native'
import { FILE_PREFIX } from '@shared/contracts/files'
import { recordKindNames, recordLinkSchema, recordSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto, RecordDto } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Fill, Link, Row, Text } from '../../ui'
import { useAct } from './parts'

/** api.ts keeps the server's address to itself. The address of a stored photo starts with it. */
const apiBase = () => photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length)

/** What the patient shared for this appointment. Loaded only when somebody asks; every opening is in the patient's log. */
export function SharedRecords({ one }: { one: AppointmentDto }) {
  const { act, busy } = useAct()
  const [records, setRecords] = useState<RecordDto[]>()
  const base = `/healthcare/partner/places/${one.place.id}/appointments/${one.id}/records`
  const load = () => void act(async () => setRecords(await api(base, z.array(recordSchema))))
  const open = (id: string) =>
    void act(async () => {
      const { path } = await api(`${base}/${id}/link`, recordLinkSchema, { method: 'POST' })
      await Linking.openURL(apiBase() + path)
    })
  if (!records) return <Link label={busy ? 'Loading…' : 'Records from the patient'} onPress={load} />
  if (!records.length) return <Text tone="muted">The patient has not shared any records.</Text>
  return records.map((record) => (
    <Row key={record.id}>
      <Fill><Text>{record.title}, {recordKindNames[record.kind]} of {record.patientName}</Text></Fill>
      <Link label="Open" onPress={() => open(record.id)} />
    </Row>
  ))
}
