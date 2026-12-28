import { useEffect, useState } from 'react'
import { Image, Platform, StyleSheet, View } from 'react-native'
import type { ImageStyle, StyleProp } from 'react-native'
import { FILE_PREFIX } from '@shared/contracts/files'
import type { BookingState } from '@shared/contracts/pet-care'
import { shootPlaceNames, shootStyleNames } from '@shared/contracts/pet-care/photography'
import type { ShootCard, ShootPackage, ShootStage } from '@shared/contracts/pet-care/photography'
import { photoUrl } from '../../api'
import { rupees } from '../../kit/format'
import { Icon } from '../../ui'
import { Line, Words, icons, k } from './parts'

type Tone = 'live' | 'done' | 'off'
const stages: Record<Exclude<ShootStage, 'over'>, { label: string; tone: Tone }> = {
  asked: { label: 'Waiting for an answer', tone: 'live' },
  to_pay: { label: 'Accepted, please pay', tone: 'live' },
  booked: { label: 'Confirmed', tone: 'live' },
  shooting: { label: 'Session is going on', tone: 'live' },
  previews: { label: 'Previews are being made', tone: 'live' },
  choosing: { label: 'Choose your photos', tone: 'live' },
  editing: { label: 'Photos are being edited', tone: 'live' },
  delivered: { label: 'Photos are ready', tone: 'done' },
}
const ends: Partial<Record<BookingState, string>> = { declined: 'Not possible', refused: 'Ended without photos', no_show: 'Missed', cancelled: 'Cancelled' }
export const stageWords = ({ stage, status }: Pick<ShootCard, 'stage' | 'status'>) =>
  stage === 'over' ? { label: ends[status] ?? 'Ended', tone: 'off' as const } : stages[stage]

export const shootSteps = ['Asked', 'Accepted', 'Session', 'Choose photos', 'Editing', 'Photos ready'] as const
const steps: readonly ShootStage[][] = [['asked'], ['to_pay', 'booked'], ['shooting', 'previews'], ['choosing'], ['editing'], ['delivered']]
export const shootStep = (stage: ShootStage) => steps.findIndex((some) => some.includes(stage))

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Everything that is fixed by the package. */
export const PackageLines = ({ item }: { item: Omit<ShootPackage, 'id' | 'isActive'> }) => (
  <>
    <Words>{shootStyleNames[item.style]} · {shootPlaceNames[item.place]} · {item.minutes} minutes</Words>
    {item.about !== '' && <Words>{item.about}</Words>}
    {item.meetingPoint !== '' && <Words>You meet here: {item.meetingPoint}</Words>}
    <Line name="Edited photos" value={String(item.photos)} />
    <Line name="Each extra photo" value={rupees(item.extraPhotoPaise)} />
    <Line name="Animals" value={`Up to ${item.maxAnimals}`} />
    <Line name="People" value={item.maxPeople ? `Up to ${item.maxPeople}` : 'Only animals'} />
    <Line name="Photos are ready" value={`${count(item.deliveryDays, 'day')} after you chose`} />
  </>
)

type Browser = { FileReader: new () => { result: unknown; onload: (() => void) | null; onerror: (() => void) | null; readAsDataURL: (blob: Blob) => void } }
/** A browser cannot send the login with an image, so there the photo is read first. */
async function readPhoto(uri: string, token: string) {
  const response = await fetch(uri, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error('This photo could not be opened.')
  const blob = await response.blob()
  return new Promise<string>((done, fail) => {
    const reader = new (globalThis as unknown as Browser).FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(new Error('This photo could not be read.'))
    reader.readAsDataURL(blob)
  })
}

/** A photo of a session. It has no public address: the server gives it only to the owner. */
export function PrivatePhoto({ path, token, label, style, isWhole = false }: { path: string; token: string; label: string; style: StyleProp<ImageStyle>; isWhole?: boolean }) {
  const uri = photoUrl(FILE_PREFIX).slice(0, -FILE_PREFIX.length) + path
  const [read, setRead] = useState<{ of: string; data: string }>()
  const [failed, setFailed] = useState('')
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined
    let isOld = false
    readPhoto(uri, token).then((data) => isOld || setRead({ data, of: uri }), () => isOld || setFailed(uri))
    return () => {
      isOld = true
    }
  }, [token, uri])
  const source = Platform.OS !== 'web' ? { headers: { Authorization: `Bearer ${token}` }, uri } : read?.of === uri ? { uri: read.data } : undefined
  if (!source || failed === uri) {
    return <View accessibilityLabel={failed === uri ? `${label} could not be opened` : label} style={[style, styles.empty]}><Icon size={24} source={icons.gallery} tint={k.muted} /></View>
  }
  return <Image accessibilityLabel={label} onError={() => setFailed(uri)} resizeMode={isWhole ? 'contain' : 'cover'} source={source} style={style} />
}

const styles = StyleSheet.create({ empty: { alignItems: 'center', backgroundColor: k.lineLight, justifyContent: 'center' } })
