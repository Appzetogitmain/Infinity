import { useState } from 'react'
import { Alert, Linking, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { Bike, Phone, Send } from 'lucide-react-native'
import { resendFrom, secondsLeft } from './riderModel'
import { colors, fs } from './theme'
import { Button, useNow, useSay } from './ui'
import { messageOf, useBusy } from './useLoad'

/** The delivery partner who took an order: name, vehicle number and a button to call. `note` says where it stands. */
export function RiderRow({ driver, note }: { driver: { name: string; phone: string; vehicleNumber: string }; note?: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.avatar}>
        <Bike color={colors.info} size={18} />
      </View>
      <View style={styles.fill}>
        <NativeText style={styles.name}>{driver.name}</NativeText>
        {driver.vehicleNumber !== '' && <NativeText style={styles.sub}>{driver.vehicleNumber}</NativeText>}
        {note ? <NativeText style={styles.sub}>{note}</NativeText> : null}
      </View>
      <Pressable
        accessibilityLabel={`Call ${driver.name}`}
        accessibilityRole="button"
        onPress={() => void Linking.openURL(`tel:${driver.phone}`).catch(() => Alert.alert('Call this number', driver.phone))}
        style={styles.call}
      >
        <Phone color={colors.white} size={15} />
      </Pressable>
    </View>
  )
}

/**
 * Asks the delivery partners again, and says what the server answered. It allows this once in 30 seconds, so the
 * button counts them down from `askedAt`. `onResend` sends the request and throws with the server's reason.
 * Use it inside `Toasts`.
 */
export function Resend({ askedAt, onResend }: { askedAt: string | null; onResend: () => Promise<unknown> }) {
  const [busy, run] = useBusy()
  const say = useSay()
  const press = () =>
    void run(async () => {
      try {
        await onResend()
        say('The delivery partners were asked again.', 'success')
      } catch (error) {
        say(messageOf(error))
      }
    })
  // A new `askedAt` starts a new countdown.
  return <Countdown askedAt={askedAt} busy={busy} key={askedAt ?? ''} onPress={press} />
}

function Countdown({ askedAt, busy, onPress }: { askedAt: string | null; busy: boolean; onPress: () => void }) {
  const [from] = useState(() => resendFrom(askedAt, Date.now()))
  const left = secondsLeft(from, useNow(1000))
  return (
    <Button
      busy={busy}
      disabled={left > 0}
      icon={Send}
      label={left > 0 ? `Resend to delivery partner (${left}s)` : 'Resend to delivery partner'}
      onPress={onPress}
      tone="soft"
    />
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  avatar: { alignItems: 'center', backgroundColor: colors.infoSoft, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  name: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  call: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
})
