import { useState } from 'react'
import { Alert, Linking, View } from 'react-native'
import { sosSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Button, color } from '../../ui'
import type { Change } from './Ride'
import { locate } from './location'
import { rupees } from './model'
import { Choice, Floating, Sheet, Side, Words, box, icons, text } from './parts'
import { useTaxi } from './store'

/** Asks why, and says what it costs before anything happens. */
export function CancelSheet({ ride, busy, change, onClose }: { ride: RideDto; busy: boolean; change: Change; onClose: () => void }) {
  const { config } = useTaxi()
  const [reason, setReason] = useState('')
  const feePaise = ride.cancelNowPaise ?? 0
  const word = ride.parcel ? 'parcel' : 'ride'
  const reasons = (config?.cancelReasons ?? ['Plans have changed']).filter((one) => ride.driver || !/driver/i.test(one))
  return (
    <Sheet
      footer={
        <View style={box.gap}>
          <Button
            busy={busy}
            disabled={!reason}
            icon={icons.close}
            label={`Cancel ${word}`}
            onPress={() =>
              void change('cancel', { reason }, feePaise ? `Cancelled. ${rupees(feePaise)} is added to your next ride.` : `Your ${word} is cancelled.`).then(onClose)
            }
            tint={color.red}
          />
          <View style={box.row}>
            <Side icon={icons.check} label={`Keep ${word}`} onPress={onClose} />
          </View>
        </View>
      }
      onClose={onClose}
      title={`Why cancel this ${word}?`}
    >
      <Words style={feePaise ? text.error : undefined}>
        {feePaise ? `Cancelling now costs ${rupees(feePaise)}. It is added to your next ride.` : 'Cancelling is free right now.'}
      </Words>
      <View accessibilityRole="radiogroup" style={box.gap}>
        {reasons.map((one) => (
          <Choice key={one} on={one === reason} onPress={() => setReason(one)} title={one} />
        ))}
      </View>
    </Sheet>
  )
}

/** Alerts our team at once, and opens the phone with the emergency number. */
export function Sos({ ride }: { ride: RideDto }) {
  const { config } = useTaxi()
  const number = config?.emergencyNumber ?? '112'
  const send = async () => {
    // The alert must not wait for the location.
    const location = await Promise.race([locate(), new Promise<null>((done) => setTimeout(() => done(null), 3_000))]).catch(() => null)
    await api('/mobility/sos', sosSchema, { body: { location, rideId: ride.id }, method: 'POST' })
    Alert.alert('Our team sees your alert', `In danger? Stay on the phone with ${number}.`)
  }
  const press = () =>
    Alert.alert('Do you need help?', `This alerts our team and calls ${number}.`, [
      { style: 'cancel', text: 'No' },
      {
        onPress: () => {
          void Linking.openURL(`tel:${number}`).catch(() => {})
          void send().catch(() => Alert.alert('Could not reach our team', `Please call ${number}.`))
        },
        style: 'destructive',
        text: 'Get help',
      },
    ])
  return <Floating icon={icons.sos} label="Emergency" onPress={press} style={{ backgroundColor: color.error }} tint={color.white} />
}
