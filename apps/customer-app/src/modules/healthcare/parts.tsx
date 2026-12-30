/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useState } from 'react'
import { Image, Linking, Platform, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { ViewStyle } from 'react-native'
import { emergencyNumbers } from '@shared/contracts/healthcare'
import type { ServiceId, Specialty } from '@shared/contracts/healthcare'
import { ApiRequestError } from '@shared/contracts/http'
import { photoUrl } from '../../api'
import { makeLook } from '../../kit/look'
import { Press, icons as common } from '../../kit/parts'
import { messageOf } from '../../kit/useLoad'
import { Icon, Label } from '../../ui'

export { BillCard, Chips, Press } from '../../kit/parts'

export const icons = {
  ...common,
  arrow: require('./images/back.png'),
  bell: require('../../images/bell.png'),
  calendar: require('./images/calendar.png'),
  clinic: require('./images/clinic.png'),
  document: require('../../images/document.png'),
  home: require('../../images/home.png'),
  hospital: require('./images/hospital.png'),
  shield: require('./images/shield.png'),
} as const satisfies Record<string, number>
/** Drawn until an admin uploads a picture. */
export const specialtyIcons: Record<Specialty, number> = {
  bones: require('./images/bones.png'), brain: require('./images/brain.png'), child: require('./images/child.png'), dental: require('./images/dental.png'), elderly: require('./images/elderly.png'),
  ent: require('./images/ent.png'), eye: require('./images/eye.png'), general: require('./images/general.png'), heart: require('./images/heart.png'), mental: require('./images/mental.png'),
  physiotherapy: require('./images/physiotherapy.png'), skin: require('./images/skin.png'), stomach: require('./images/stomach.png'), women: require('./images/women.png'),
}
/** In colour. The others are drawn in one colour. */
export const servicePictures: Record<ServiceId, number> = {
  ambulances: require('./images/services/ambulances.webp'), checkup: require('./images/services/checkup.webp'), clinic: require('./images/services/clinic.webp'), doctors: require('./images/services/doctors.webp'),
  home: require('./images/services/home.webp'), hospital: require('./images/services/hospital.webp'), online: require('./images/services/online.webp'), records: require('./images/services/records.webp'),
}

/** The blue of Healthcare, and the red of an emergency. The Vendor app has the same blue. */
export const color = { brand: '#1660E8', dark: '#0B47B8', emergency: '#C81E1E', line: '#DCE6F7', sub: '#4B5A73', text: '#0D1B36', tint: '#E8F0FF', white: '#FFFFFF' } as const

const look = makeLook({
  headerTop: 18,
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
export const { Banners, Bone, Btn: Button, CancelSheet, Chip, Failed, Field, Footer, Header, IconButton, Loading, Notice, Option, Photo, SearchBox, SectionHead, StatusPill, TabBar, TextLink, Words, box, text } = look

export const call = (number: string) => void Linking.openURL(`tel:${number}`).catch(() => {})
export const openMap = ({ latitude, longitude }: { latitude: number; longitude: number }) =>
  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`).catch(() => {})

/** A gradient. React Native has another name for it than the browser preview. */
export const shade = (css: string): ViewStyle => (Platform.OS === 'web' ? ({ backgroundImage: css } as ViewStyle) : { experimental_backgroundImage: css })

/** The doctor in a circle: the photo of the clinic, or a drawing until there is one that loads. */
export function Face({ photo, size }: { photo: string; size: number }) {
  const [failed, setFailed] = useState('')
  const isShown = photo !== '' && failed !== photo
  return <Image accessible={false} onError={() => setFailed(photo)} source={isShown ? { uri: photoUrl(photo) } : (require('./images/face.webp') as number)} style={[styles.face, { borderRadius: size / 2, height: size, width: size }]} />
}

/** A narrow phone, or one with large letters. */
export function useSmall() {
  const { fontScale, width } = useWindowDimensions()
  return width / Math.min(fontScale, 1.2) < 350
}

/** Calls work without internet, so nothing here waits for the server. */
export const Emergency = ({ onAmbulances }: { onAmbulances?: () => void }) => {
  const isSmall = useSmall()
  return (
  <View style={styles.emergency}>
    <View style={[styles.words, isSmall && styles.wordsSmall]}>
      <Words style={styles.title}>Emergency?</Words>
      {onAmbulances ? (
        <Press accessibilityLabel="Ambulances of hospitals nearby" hitSlop={12} onPress={onAmbulances}>
          <Words style={styles.more}>Ambulances nearby</Words>
        </Press>
      ) : <Words style={text.small}>Call now</Words>}
    </View>
    {emergencyNumbers.map(({ number, name }) => (
      <Press accessibilityLabel={`Call ${name}, ${number}`} key={number} onPress={() => call(number)} style={styles.call}>
        <Icon size={16} source={icons.phone} tint={color.emergency} />
        <View>
          <Label style={styles.number}>{number}</Label>
          <Label style={styles.callName}>{name}</Label>
        </View>
      </Press>
    ))}
  </View>
  )
}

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
  face: { backgroundColor: color.tint },
  emergency: { alignItems: 'center', backgroundColor: color.white, borderRadius: 20, boxShadow: '0px 6px 18px #0B47B814', flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 10, paddingLeft: 16 },
  words: { flexBasis: 112, flexGrow: 1, gap: 2 },
  wordsSmall: { flexBasis: '100%' },
  title: { color: color.text, fontSize: 15, fontWeight: '700' },
  more: { color: color.emergency, fontSize: 12.5, fontWeight: '600' },
  call: { alignItems: 'center', flexGrow: 1, justifyContent: 'center', backgroundColor: '#FDECEC', borderRadius: 14, flexDirection: 'row', gap: 7, minHeight: 48, paddingHorizontal: 11 },
  number: { color: color.emergency, fontSize: 15, fontWeight: '800', lineHeight: 18 },
  callName: { color: '#8F1D1D', fontSize: 10.5, fontWeight: '500', lineHeight: 13 },
})
