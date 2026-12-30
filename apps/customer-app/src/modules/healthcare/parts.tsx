/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { emergencyNumbers } from '@shared/contracts/healthcare'
import type { ServiceId, Specialty } from '@shared/contracts/healthcare'
import { ApiRequestError } from '@shared/contracts/http'
import { makeLook } from '../../kit/look'
import { Press, icons as common } from '../../kit/parts'
import { messageOf } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'

export { BillCard, Chips, Press } from '../../kit/parts'

export const icons = {
  ...common,
  arrow: require('./images/back.png'),
  calendar: require('./images/calendar.png'),
  clinic: require('./images/clinic.png'),
  document: require('../../images/document.png'),
  hospital: require('./images/hospital.png'),
  shield: require('./images/shield.png'),
} as const satisfies Record<string, number>
/** Drawn until an admin uploads a picture. */
export const specialtyIcons: Record<Specialty, number> = {
  bones: require('./images/bones.png'), brain: require('./images/brain.png'), child: require('./images/child.png'), dental: require('./images/dental.png'), elderly: require('./images/elderly.png'),
  ent: require('./images/ent.png'), eye: require('./images/eye.png'), general: require('./images/general.png'), heart: require('./images/heart.png'), mental: require('./images/mental.png'),
  physiotherapy: require('./images/physiotherapy.png'), skin: require('./images/skin.png'), stomach: require('./images/stomach.png'), women: require('./images/women.png'),
}
export const serviceIcons: Record<ServiceId, number> = {
  ambulances: require('./images/ambulance.png'), checkup: require('./images/tests.png'), clinic: icons.clinic, doctors: specialtyIcons.general,
  home: require('./images/home.png'), hospital: icons.hospital, online: require('./images/video.png'), records: icons.document,
}

/** The blue of Healthcare, and the red of an emergency. The Vendor app has the same blue. */
export const color = { brand: '#1660E8', dark: '#0B47B8', emergency: '#C81E1E', line: '#DCE6F7', sub: '#4B5A73', text: '#0D1B36', tint: '#E8F0FF', white: '#FFFFFF' } as const

const look = makeLook({
  accent: color.brand,
  chip: '#F0F4FB',
  danger: '#C81E1E',
  dangerTint: '#FEF2F2',
  dark: color.dark,
  done: ['#0B7A3B', '#DEF4E3'],
  emptyIcon: icons.person,
  line: color.line,
  lineLight: '#E7EEFA',
  muted: '#8593AB',
  page: '#F5F8FE',
  ring: '#B5CFFF',
  sub: color.sub,
  success: '#0B7A3B',
  text: color.text,
  tint: color.tint,
  white: color.white,
})
export const { Banners, Bone, Btn: Button, CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Option, Photo, SearchBox, SectionHead, StatusPill, TextLink, Words, box, text } = look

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
