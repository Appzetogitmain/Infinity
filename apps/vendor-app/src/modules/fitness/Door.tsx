import { useState } from 'react'
import { visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto, VisitDto } from '@shared/contracts/fitness/partner'
import { QrCode } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Input, Strong, Text } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { canScan, scan } from './desk'
import { codeIn, plural, showTime } from './model'

/** The entrance: the customer shows a code in the Infinity app, and it is scanned or typed here. */
export function Door({ venue }: { venue: OwnedVenueDto }) {
  const [typed, setTyped] = useState('')
  const [visit, setVisit] = useState<VisitDto>()
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const letIn = async (code: string) => {
    setVisit(await api(`/fitness/partner/venues/${venue.id}/check-ins`, visitSchema, { body: { code }, method: 'POST' }))
    setTyped('')
  }
  const start = (action: () => Promise<void>) =>
    void run(async () => {
      setVisit(undefined)
      setError('')
      await action().catch((e: unknown) => setError(messageOf(e)))
    })
  const send = () =>
    start(async () => {
      const code = codeIn(typed)
      if (!code) return setError('Enter the 6-digit code.')
      await letIn(code)
    })
  const read = () =>
    start(async () => {
      const text = await scan()
      if (!text) return
      const code = codeIn(text)
      if (!code) return setError('This is not an Infinity entry code. Ask the customer to tap "Show entry code".')
      await letIn(code)
    })
  return (
    <>
      <Box>
        <Strong>Entry code</Strong>
        <Text tone="muted">{'Ask the customer to open their booking or membership and tap "Show entry code". A code works once, for a minute.'}</Text>
        {canScan && <Button busy={busy} icon={QrCode} label="Scan the QR code" onPress={read} />}
        <Input keyboardType="number-pad" label={canScan ? 'Or type the 6 digits' : '6-digit code'} maxLength={7} onChangeText={setTyped} onSubmitEditing={send} value={typed} />
        <Button busy={busy} disabled={!codeIn(typed)} label="Check in" onPress={send} tone={canScan ? 'soft' : 'primary'} />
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
