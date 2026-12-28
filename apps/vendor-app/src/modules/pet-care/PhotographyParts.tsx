import { useEffect, useState } from 'react'
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native'
import type { BookingState } from '@shared/contracts/pet-care'
import type { ShootCard, ShootStage } from '@shared/contracts/pet-care/photography'
import { ImageOff, X } from 'lucide-react-native'
import { colors } from '../../theme'
import { useLoad } from '../../useLoad'
import { today } from './model'
import { apiBase, savedToken } from './upload'

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'
const stages: Record<Exclude<ShootStage, 'over'>, [string, Tone]> = {
  asked: ['New', 'warning'], to_pay: ['Waits for the advance', 'info'], booked: ['Confirmed', 'info'], shooting: ['Session is going on', 'info'], previews: ['Send the previews', 'warning'],
  choosing: ['Owner chooses', 'info'], editing: ['Send the edited photos', 'warning'], delivered: ['Delivered', 'success'],
}
const ends: Partial<Record<BookingState, string>> = { declined: 'Declined', refused: 'Ended without photos', no_show: 'Did not come', cancelled: 'Cancelled' }
export const isLate = ({ deliverBy, deliveredAt, stage }: Pick<ShootCard, 'deliverBy' | 'deliveredAt' | 'stage'>) => stage !== 'over' && !deliveredAt && deliverBy !== null && deliverBy < today()
export const stageOf = (shoot: ShootCard): [string, Tone] => (shoot.stage === 'over' ? [ends[shoot.status] ?? 'Ended', 'neutral'] : isLate(shoot) ? ['Photos are late', 'danger'] : stages[shoot.stage])

export const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** A browser cannot send the login with an image, so there the photo is read first. */
async function readPhoto(uri: string, token: string) {
  const response = await fetch(uri, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new Error('This photo could not be opened.')
  const blob = await response.blob()
  return new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(new Error('This photo could not be read.'))
    reader.readAsDataURL(blob)
  })
}

/** A preview of a session. It has no public address, so it is read with the login. */
export function PrivatePhoto({ path, label, onRemove, isLarge = false }: { path: string; label: string; onRemove?: (() => void) | undefined; isLarge?: boolean }) {
  const uri = `${apiBase()}${path}`
  const { data: token } = useLoad(savedToken, 0, 'pet-care/token')
  const [read, setRead] = useState('')
  const [isFailed, setFailed] = useState(false)
  useEffect(() => {
    if (Platform.OS !== 'web' || !token) return undefined
    let isOld = false
    readPhoto(uri, token).then((data) => isOld || setRead(data), () => isOld || setFailed(true))
    return () => {
      isOld = true
    }
  }, [token, uri])
  const source = Platform.OS === 'web' ? (read ? { uri: read } : undefined) : token ? { headers: { Authorization: `Bearer ${token}` }, uri } : undefined
  const style = isLarge ? styles.large : styles.photo
  return (
    <View>
      {source && !isFailed
        ? <Image accessibilityLabel={label} onError={() => setFailed(true)} resizeMode={isLarge ? 'contain' : 'cover'} source={source} style={style} />
        : <View accessibilityLabel={isFailed ? `${label} could not be opened` : label} accessible style={[style, styles.empty]}>{isFailed && <ImageOff color={colors.textMuted} size={20} />}</View>}
      {onRemove && (
        <Pressable accessibilityLabel={`Remove ${label.toLowerCase()}`} accessibilityRole="button" hitSlop={8} onPress={onRemove} style={styles.remove}>
          <X color={colors.white} size={14} />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center' },
  large: { borderRadius: 12, height: 380, width: '100%' },
  photo: { backgroundColor: colors.surfaceLight, borderRadius: 12, height: 84, width: 84 },
  remove: { alignItems: 'center', backgroundColor: colors.deep, borderRadius: 11, height: 22, justifyContent: 'center', position: 'absolute', right: 4, top: 4, width: 22 },
})
