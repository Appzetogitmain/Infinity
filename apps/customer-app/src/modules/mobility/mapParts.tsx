import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import type { VehicleKind } from '@shared/contracts/mobility'
import { Icon, Text, color, themed } from '../../ui'
import { between } from './map'
import type { Point } from './map'
import { icons } from './parts'

/* What Google's map and the free map both use. */

/** Between two answers of the server a car glides this long, instead of jumping. */
const GLIDE_MS = 4_500
const STEP_MS = 90
export const LINE = '#1B2438'
/** The zoom for one place. */
export const STREET = 15.5
/** Metres around the pickup where drivers are looked for. */
export const AROUND = 260

export type Pin = Point & { id: string; kind: 'pickup' | 'stop' | 'drop'; label: string; isPoint?: boolean; onPress?: () => void }
export type MapVehicle = Point & { id: string; kind: VehicleKind; imageUrl?: string }

export type RideMapProps = {
  fit: Point[]
  view: string
  top: number
  bottom: number
  pins?: Pin[]
  vehicles?: MapVehicle[]
  road?: Point[]
  /** The road is not known, so the line is a straight one. */
  isGuess?: boolean
  searchAround?: Point | undefined
  showsMe?: boolean
  /** For choosing a place: told where the middle is after each move by hand. */
  onCenter?: (center: Point) => void
  onMove?: () => void
  children?: ReactNode
}

/** Moves to a new place over a few seconds. */
export function useGlide({ latitude, longitude }: Point) {
  const [at, setAt] = useState<Point>({ latitude, longitude })
  const from = useRef(at)
  useEffect(() => {
    const [start, end, began] = [from.current, { latitude, longitude }, Date.now()]
    if (start.latitude === latitude && start.longitude === longitude) return
    const timer = setInterval(() => {
      const part = Math.min(1, (Date.now() - began) / GLIDE_MS)
      from.current = between(start, end, part)
      setAt(from.current)
      if (part === 1) clearInterval(timer)
    }, STEP_MS)
    return () => clearInterval(timer)
  }, [latitude, longitude])
  return at
}

const pinColors = () => ({ drop: color.red, pickup: color.success, stop: color.text })

/** A label above a dot. The end of the dot is the place. Tapping it changes the place. */
export function PinLabel({ pin: { kind, label, isPoint = false, onPress } }: { pin: Pin }) {
  const tint = pinColors()[kind]
  return (
    <Pressable accessibilityLabel={`${kind}: ${label}`} accessibilityRole={onPress ? 'button' : 'text'} disabled={!onPress} onPress={onPress} style={styles.pin}>
      {isPoint ? (
        <>
          <View style={[styles.point, { backgroundColor: tint }]}>
            <Text maxFontSizeMultiplier={1.1} style={styles.pointText}>
              {label}
            </Text>
          </View>
          <View style={[styles.tail, { borderTopColor: tint }]} />
        </>
      ) : (
        <View style={styles.bubble}>
          <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={styles.bubbleText}>
            {label}
          </Text>
          {onPress && <Icon size={12} source={kind === 'stop' ? icons.close : icons.edit} tint={color.textMuted} />}
        </View>
      )}
      <View style={[styles.dot, { backgroundColor: tint }]} />
    </Pressable>
  )
}

const styles = themed(() => ({
  pin: { alignItems: 'center' },
  point: { borderRadius: 20, boxShadow: '0px 2px 8px #00001A33', paddingHorizontal: 14, paddingVertical: 7 },
  pointText: { color: color.white, fontSize: 12, fontWeight: '600' },
  tail: { borderLeftColor: 'transparent', borderLeftWidth: 6, borderRightColor: 'transparent', borderRightWidth: 6, borderTopWidth: 7, height: 0, width: 0 },
  bubble: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 10,
    boxShadow: '0px 2px 8px #00001A33',
    flexDirection: 'row',
    gap: 6,
    maxWidth: 190,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bubbleText: { color: color.text, flexShrink: 1, fontSize: 11.5, fontWeight: '600' },
  dot: { borderColor: color.white, borderRadius: 7, borderWidth: 3, boxShadow: '0px 1px 4px #00001A55', height: 14, marginTop: 4, width: 14 },
}))
