import { useCallback, useState } from 'react'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { clientSchema, measurementInputSchema, progressSchema } from '@shared/contracts/fitness/services'
import type { ClientDto } from '@shared/contracts/fitness/services'
import { Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Empty, Failed, Fill, Loading, Page, Row, SearchBox, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { Form, typed } from './Form'
import { nextDays, plural, showDate, showDay } from './model'

const listSchema = z.array(clientSchema)

export function Clients({ venue, onOpen }: { venue: OwnedVenueDto; onOpen: (client: ClientDto) => void }) {
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/clients`, listSchema), [venue.id])
  const { data, error, reload } = useLoad(load, 60_000)
  const [search, setSearch] = useState('')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const shown = data.filter(({ name, phone }) => `${name} ${phone}`.toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <>
      <SearchBox label="Search by name or phone" onChange={setSearch} value={search} />
      {shown.length === 0 && <Empty icon={Users}>No clients yet. They show here after their first appointment or package.</Empty>}
      {shown.map((client) => (
        <Box key={client.customerId} onPress={() => onOpen(client)}>
          <Row>
            <Fill>
              <Strong>{client.name}</Strong>
              <Text size="caption" tone="muted">{plural(client.sessionsDone, 'session')} done · {client.sessionsLeft} left to book</Text>
              <Text size="caption" tone="muted">{client.nextAt ? `Next: ${showDate(client.nextAt)}` : 'Nothing booked'}</Text>
            </Fill>
            {client.isShared && <Tag label="Shares progress" tone="success" />}
          </Row>
        </Box>
      ))}
    </>
  )
}
export const ClientsPage = ({ onBack, ...props }: Parameters<typeof Clients>[0] & { onBack: () => void }) => (
  <Page onBack={onBack} title="Client progress">
    <Clients {...props} />
  </Page>
)

const kg = (grams: number | null) => (grams === null ? '' : `${grams / 1000} kg`)
/** Goals and body values, only while the client shares them. */
export function ClientPage({ venue, client, canCoach, onBack }: { venue: OwnedVenueDto; client: ClientDto; canCoach: boolean; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}/clients/${client.customerId}/progress`
  const isOpen = client.isShared && canCoach
  const load = useCallback(async () => (isOpen ? api(path, progressSchema) : null), [isOpen, path])
  const { data, error, reload } = useLoad(load)
  const [isAdding, setIsAdding] = useState(false)
  if (isAdding) {
    return (
      <Form
        fields={[
          { key: 'day', kind: 'day', label: 'Day' }, { key: 'weight', kind: 'money', label: 'Weight in kg (optional)' }, { key: 'waist', kind: 'money', label: 'Waist in cm (optional)' },
          { key: 'fat', kind: 'percent', label: 'Body fat in % (optional)' }, { key: 'report', kind: 'long', label: 'Report and next steps' },
        ]}
        initial={{ day: typed.day(nextDays(1)[0]!) }}
        intro="The client sees this and can delete it."
        onBack={() => setIsAdding(false)}
        onSend={async (body) => {
          await api(path, progressSchema, { body, method: 'POST' })
          await reload()
          setIsAdding(false)
        }}
        schema={measurementInputSchema}
        // Typed like money: two digits after the point.
        shape={({ day, report, weight, waist, fat }) => ({ bodyFatBps: fat || null, day, report, waistMm: waist ? Number(waist) / 10 : null, weightGrams: weight ? Number(weight) * 10 : null })}
        title="Assessment"
      />
    )
  }
  return (
    <Page onBack={onBack} title={client.name}>
      <Box>
        <Text tone="muted">+91 {client.phone}</Text>
        <Text>{plural(client.sessionsDone, 'session')} done · {client.sessionsLeft} left to book</Text>
        {client.nextAt && <Text>Next: {showDate(client.nextAt)}</Text>}
      </Box>
      {!isOpen && (
        <Box>
          <Strong>Progress is private</Strong>
          <Text tone="muted">{canCoach ? 'Ask the client to open Fitness, Memberships, My progress, and share it with you.' : 'Only trainers read it, and only when the client shares it.'}</Text>
        </Box>
      )}
      {isOpen && !data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && (
        <>
          <Box>
            <Strong>{data.profile.goals.join(', ') || 'No goal yet'}</Strong>
            <Text tone="muted">{[data.profile.heightCm ? `${data.profile.heightCm} cm` : '', data.profile.targetGrams ? `target ${kg(data.profile.targetGrams)}` : '', data.profile.activityLevel && `${data.profile.activityLevel} activity`, data.profile.experience].filter(Boolean).join(' · ') || 'Nothing else filled in'}</Text>
          </Box>
          <Button label="Add an assessment" onPress={() => setIsAdding(true)} />
          {[...data.measurements].reverse().map((one) => (
            <Box key={one.id}>
              <Strong>{showDay(one.day)}</Strong>
              <Text>{[kg(one.weightGrams), one.waistMm ? `waist ${one.waistMm / 10} cm` : '', one.bodyFatBps ? `${one.bodyFatBps / 100}% body fat` : ''].filter(Boolean).join(' · ')}</Text>
              {one.report !== '' && <Text>{one.report}</Text>}
              <Text size="caption" tone="muted">{one.by === 'You' ? 'Written by the client' : one.by}</Text>
            </Box>
          ))}
        </>
      )}
    </Page>
  )
}
