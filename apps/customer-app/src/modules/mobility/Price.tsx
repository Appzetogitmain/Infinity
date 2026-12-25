import { useState } from 'react'
import { Pressable, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import type { PriceRange } from '@shared/contracts/mobility'
import { Button, Icon, Label, color, themed } from '../../ui'
import { priceStops, rupees } from './model'
import { Chip, Sheet, Words, box, icons } from './parts'

const THUMB = 30
const MAX_NAMES = 7

/**
 * "Set a price that works for you". The slider moves the fare within the range of the server, which checks it
 * again when the ride is booked. The lowest price asks once more first.
 */
export function PriceSheet({
  range,
  normalPaise,
  vehicle,
  verb,
  coverPaise,
  busy,
  onBook,
  onClose,
}: {
  range: PriceRange
  normalPaise: number
  vehicle: string
  verb: 'Book' | 'Schedule'
  /** Added to every price. */
  coverPaise: number
  busy: boolean
  /** Null is the normal fare. */
  onBook: (farePaise: number | null) => void
  onClose: () => void
}) {
  const stops = priceStops(range, normalPaise)
  const normal = stops.indexOf(normalPaise)
  const [index, setIndex] = useState(normal)
  const [isUnsure, setIsUnsure] = useState(false)
  const paise = stops[index] ?? normalPaise
  const isLower = paise < normalPaise
  const [icon, hint, tint] = isLower
    ? [icons.less, 'Lower chance of getting a ride', color.red]
    : paise > normalPaise
      ? [icons.more, 'Higher chance of getting a ride', color.success]
      : [icons.idea, 'The higher the price, the higher the chance of getting a ride', color.textMuted]
  const book = () => onBook(paise === normalPaise ? null : paise)
  const close = () => !busy && onClose()

  if (isUnsure) {
    return (
      <Sheet onClose={close} title="A low price">
        <View style={styles.center}>
          <View style={styles.low}>
            <Icon size={36} source={icons.less} tint={color.red} />
          </View>
          <Words style={styles.lowTitle}>{rupees(paise)} is on the low side for the driver’s effort</Words>
          <Words style={styles.lowText}>Drivers may not accept it. Add a little to get a ride faster.</Words>
          <View style={[box.row, box.wrap, styles.choices]}>
            {[normalPaise, ...stops.filter((stop) => stop > normalPaise).slice(0, 2)].map((stop) => (
              <Chip
                key={stop}
                label={rupees(stop)}
                onPress={() => {
                  setIndex(stops.indexOf(stop))
                  setIsUnsure(false)
                }}
              />
            ))}
          </View>
        </View>
        <Button busy={busy} label={`${verb} for ${rupees(paise + coverPaise)} anyway`} onPress={book} />
      </Sheet>
    )
  }

  const every = Math.ceil(stops.length / MAX_NAMES)
  return (
    <Sheet onClose={close} title="Set a price that works for you">
      <View style={styles.center}>
        <View accessibilityLiveRegion="polite" style={styles.priceBox}>
          <Label style={styles.price}>{rupees(paise)}</Label>
        </View>
        <View style={styles.hint}>
          <Icon size={18} source={icon} tint={tint} />
          <Words style={[styles.hintText, { color: tint }]}>{hint}</Words>
        </View>
      </View>
      <View>
        <View style={styles.names}>
          {stops.map((stop, i) => {
            const by = stop - normalPaise
            const isShown = i === normal || i === 0 || i === stops.length - 1 || (i % every === 0 && Math.abs(i - normal) > 1)
            return (
              <View key={stop} style={styles.name}>
                {isShown && (
                  <Label style={[styles.nameText, by < 0 && styles.less, by === 0 && styles.normal]}>
                    {by === 0 ? '◆' : `${by > 0 ? '+' : '−'}${Math.round(Math.abs(by) / 100)}`}
                  </Label>
                )}
              </View>
            )
          })}
        </View>
        <Slider count={stops.length} index={index} label={rupees(paise)} onIndex={setIndex} tint={isLower ? color.red : color.success} />
      </View>
      {index !== normal && (
        <Pressable accessibilityRole="button" onPress={() => setIndex(normal)} style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
          <Icon size={17} source={icons.reset} tint={color.text} />
          <Label style={styles.resetText}>Reset to {rupees(normalPaise)}</Label>
        </Pressable>
      )}
      {coverPaise > 0 && <Words style={styles.lowText}>With {rupees(coverPaise)} for the cover you chose.</Words>}
      <Button busy={busy} label={`${verb} ${vehicle} for ${rupees(paise + coverPaise)}`} onPress={() => (index === 0 && isLower ? setIsUnsure(true) : book())} />
    </Sheet>
  )
}

function Slider({ count, index, label, tint, onIndex }: { count: number; index: number; label: string; tint: string; onIndex: (index: number) => void }) {
  const [width, setWidth] = useState(0)
  const room = Math.max(1, width - THUMB)
  const leftOf = (i: number) => (count > 1 ? (i / (count - 1)) * room : 0)
  const slide = ({ nativeEvent: { locationX } }: GestureResponderEvent) => {
    const next = Math.min(count - 1, Math.max(0, Math.round(((locationX - THUMB / 2) / room) * (count - 1))))
    if (width > THUMB && next !== index) onIndex(next)
  }
  return (
    <View
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel="Price"
      accessibilityRole="adjustable"
      accessibilityValue={{ text: label }}
      accessible
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        const next = index + (actionName === 'increment' ? 1 : -1)
        if (next >= 0 && next < count) onIndex(next)
      }}
      onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={slide}
      onResponderMove={slide}
      onResponderTerminationRequest={() => false} // the sheet must not take the finger over
      onStartShouldSetResponder={() => true}
      style={styles.slider}
    >
      <View pointerEvents="none" style={styles.track} />
      <View pointerEvents="none" style={[styles.track, { backgroundColor: tint, right: undefined, width: leftOf(index) + THUMB / 2 }]} />
      {Array.from({ length: count }, (_, i) => i > 0 && i < count - 1 && i !== index && <View key={i} pointerEvents="none" style={[styles.stop, { left: leftOf(i) + THUMB / 2 - 3 }]} />)}
      <View pointerEvents="none" style={[styles.thumb, { borderColor: tint, left: leftOf(index) }]} />
    </View>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.6 },
  center: { alignItems: 'center', gap: 12 },
  priceBox: { alignItems: 'center', backgroundColor: color.field, borderRadius: 22, minWidth: 170, paddingHorizontal: 26, paddingVertical: 18 },
  price: { color: color.text, fontSize: 42, fontWeight: '800' },
  hint: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  hintText: { flexShrink: 1, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  names: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  name: { alignItems: 'center', width: THUMB },
  nameText: { color: color.success, fontSize: 13, fontWeight: '700' },
  less: { color: color.red },
  normal: { color: color.text },
  slider: { height: 48, justifyContent: 'center' },
  track: { backgroundColor: color.line, borderRadius: 7, height: 14, left: 0, position: 'absolute', right: 0 },
  stop: { backgroundColor: color.white, borderRadius: 3, height: 6, position: 'absolute', width: 6 },
  thumb: { backgroundColor: color.white, borderRadius: THUMB / 2, borderWidth: 5, boxShadow: '0px 2px 6px #00001A40', height: THUMB, position: 'absolute', width: THUMB },
  reset: {
    alignItems: 'center',
    alignSelf: 'center',
    borderColor: color.line,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
  },
  resetText: { color: color.text, fontSize: 14, fontWeight: '700' },
  low: { alignItems: 'center', backgroundColor: '#FDEBED', borderRadius: 40, height: 80, justifyContent: 'center', width: 80 },
  lowTitle: { color: color.text, fontSize: 19, fontWeight: '800', lineHeight: 26, textAlign: 'center' },
  lowText: { textAlign: 'center' },
  choices: { justifyContent: 'center' },
}))
