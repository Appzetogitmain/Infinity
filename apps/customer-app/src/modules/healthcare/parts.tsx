import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { emergencyNumbers } from '@shared/contracts/healthcare'
import { ApiRequestError } from '@shared/contracts/http'
import { makeLook } from '../../kit/look'
import { Press, icons } from '../../kit/parts'
import { messageOf } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'

export { BillCard, Chips, Press, icons } from '../../kit/parts'

/** The teal of the Healthcare card on the home page, and the red of an emergency. */
export const color = { brand: '#027A6B', emergency: '#C81E1E', white: '#FFFFFF' } as const

const look = makeLook({
  accent: color.brand,
  chip: '#EEF3F3',
  danger: '#C81E1E',
  dangerTint: '#FEF2F2',
  dark: '#025E53',
  done: ['#0B7A3B', '#DEF4E3'],
  emptyIcon: icons.person,
  line: '#DCE6E5',
  lineLight: '#EAF1F0',
  muted: '#8A9A99',
  page: '#F3F8F7',
  ring: '#A9DDD5',
  sub: '#526160',
  success: '#0B7A3B',
  text: '#12211F',
  tint: '#DDF3EF',
  white: color.white,
})
export const { Btn: Button, CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Option, Photo, SearchBox, StatusPill, TextLink, Words, box, text } = look

export const call = (number: string) => void Linking.openURL(`tel:${number}`).catch(() => {})
export const openMap = ({ latitude, longitude }: { latitude: number; longitude: number }) =>
  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`).catch(() => {})

/** Calls work without internet, so nothing here waits for the server. */
export const Emergency = ({ onAmbulances }: { onAmbulances?: () => void }) => (
  <View style={styles.emergency}>
    <Words style={styles.words}>In an emergency, do not book. Call now:</Words>
    <View style={box.row}>
      {emergencyNumbers.map(({ number, name }) => (
        <Press accessibilityLabel={`Call ${name}, ${number}`} key={number} onPress={() => call(number)} style={styles.call}>
          <Icon size={18} source={icons.phone} tint={color.emergency} />
          <Label style={styles.number}>{`${number} ${name}`}</Label>
        </Press>
      ))}
    </View>
    {onAmbulances && (
      <Press accessibilityLabel="Ambulances of hospitals nearby" onPress={onAmbulances} style={styles.more}>
        <Label style={styles.moreText}>Ambulances of hospitals nearby ›</Label>
      </Press>
    )}
  </View>
)

/** The reason of a wrong field says more than "correct the fields". */
export const reasonOf = (error: unknown) =>
  (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs something the customer asked for, once at a time, and keeps the reason when it fails. */
export function useAction(firstError = '') {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(firstError)
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(reasonOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run }
}

const styles = StyleSheet.create({
  emergency: { backgroundColor: color.emergency, borderRadius: 22, gap: 10, padding: 14 },
  words: { color: color.white, fontSize: 14, fontWeight: '600' },
  call: { alignItems: 'center', backgroundColor: color.white, borderRadius: 22, flex: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 44, paddingHorizontal: 10 },
  more: { justifyContent: 'center', minHeight: 44 },
  moreText: { color: color.white, fontSize: 14, fontWeight: '700' },
  number: { color: color.emergency, fontSize: 14, fontWeight: '700' },
})
