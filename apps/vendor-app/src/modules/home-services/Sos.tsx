import { Linking } from 'react-native'
import { z } from 'zod'
import { api } from '../../api'
import { locate } from '../../location'
import { Button, Sheet, Text } from '../../ui'
import { path, useAct } from './parts'

/** Asks once more, so a wrong tap alarms nobody. */
export function SosSheet({ bookingId = null, onClose }: { bookingId?: string | null; onClose: () => void }) {
  const { act, busy } = useAct()
  const send = async () => {
    // Without a place the alarm still counts.
    const location = await locate().catch(() => null)
    const worked = await act(() => api(`${path}/sos`, z.null(), { body: { bookingId, location }, method: 'POST' }), 'Our team was told. Stay where it is safe.')
    if (worked) onClose()
  }
  return (
    <Sheet onClose={onClose} title="Emergency">
      <Text>Our team sees your name, number and place at once and calls you.</Text>
      <Button busy={busy} label="Tell the team now" onPress={() => void send()} tone="danger" />
      <Button label="Call the police: 112" onPress={() => void Linking.openURL('tel:112')} tone="soft" />
    </Sheet>
  )
}
