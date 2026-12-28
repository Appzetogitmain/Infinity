import { useState } from 'react'
import { checkInSchema, visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto, VisitDto } from '@shared/contracts/fitness/partner'
import { api } from '../../api'
import { Box, Button, Input, Strong, Text } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { plural, showTime } from './model'

/** The entrance: the customer shows a code in the Infinity app, and it is typed here. */
export function Door({ venue }: { venue: OwnedVenueDto }) {
  const [code, setCode] = useState('')
  const [visit, setVisit] = useState<VisitDto>()
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const send = () =>
    run(async () => {
      setVisit(undefined)
      const checked = checkInSchema.safeParse({ code })
      if (!checked.success) return setError('Enter the 6-digit code.')
      setError('')
      try {
        setVisit(await api(`/fitness/partner/venues/${venue.id}/check-ins`, visitSchema, { body: checked.data, method: 'POST' }))
        setCode('')
      } catch (e) {
        setError(messageOf(e))
      }
    })
  return (
    <>
      <Box>
        <Strong>Entry code</Strong>
        <Text tone="muted">{'Ask the customer to open their booking or membership and tap "Show entry code". A code works once, for a minute.'}</Text>
        <Input keyboardType="number-pad" label="6-digit code" maxLength={6} onChangeText={setCode} onSubmitEditing={() => void send()} value={code} />
        <Button busy={busy} disabled={code.length !== 6} label="Check in" onPress={() => void send()} />
      </Box>
      {error !== '' && (
        <Box alert>
          <Text tone="danger">{error}</Text>
        </Box>
      )}
      {visit && (
        <Box>
          <Text size="title" tone="success">Let in: {visit.customerName}</Text>
          <Text>{visit.what} · {plural(visit.people, 'person').replace('persons', 'people')} · {showTime(visit.at)}</Text>
        </Box>
      )}
    </>
  )
}
