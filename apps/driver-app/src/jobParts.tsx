import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import type { TextInputInstance } from 'react-native'
import { placeParts } from './format'
import { icons } from './modules/mobility/icons'
import { Grip, KeyboardRoom, usePull } from './parts'
import { Icon, Label, color } from './ui'

/** What a request card and the panel of a running job share, so rides and deliveries look the same. */

const hairline = '#1B1A1517'

/** A button without decoration. `main` is the one thing to do next. */
export function Act({
  label,
  onPress,
  kind = 'plain',
  busy = false,
  disabled = false,
}: {
  label: string
  onPress: () => void
  kind?: 'main' | 'plain'
  busy?: boolean
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.act, kind === 'main' && styles.main, disabled && styles.off, pressed && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={color.text} /> : <Label style={styles.actText}>{label}</Label>}
    </Pressable>
  )
}

/** A round button with only an icon, such as a call. `count` is the number of unread messages. */
export function RoundAct({ icon, label, count = 0, onPress }: { icon: number; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={count ? `${label}, ${count} new` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
    >
      <Icon size={20} source={icon} tint={color.text} />
      {count > 0 && (
        <View style={styles.count}>
          <Label style={styles.countText}>{count}</Label>
        </View>
      )}
    </Pressable>
  )
}

/** A small action in a row of equals. */
export function QuietAct({ label, icon, tint = color.text, disabled = false, onPress }: { label: string; icon: number; tint?: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.quiet, (pressed || disabled) && styles.pressed]}
    >
      <Icon size={18} source={icon} tint={tint} />
      <Label style={[styles.quietText, { color: tint }]}>{label}</Label>
    </Pressable>
  )
}

export type RouteStop = {
  /** A name, such as of a restaurant. Without one the address is split. */
  name?: string
  address: string
  /** The way to this place, such as "600 m". */
  far?: string
  /** Ends the line at the side, such as a button. */
  side?: ReactNode
}

/** The way of a job: a line from the pickup over the stops to the drop, with how far each part is. */
export function RouteLine({ stops }: { stops: RouteStop[] }) {
  return (
    <View>
      {stops.map(({ name, address, far, side }, i) => {
        const isLast = i === stops.length - 1
        const parts = name ? { name, rest: address } : placeParts(address)
        const what = i === 0 ? 'Pickup' : isLast ? 'Drop' : `Stop ${i}`
        return (
          <View accessibilityLabel={`${what}, ${parts.name}, ${parts.rest}${far ? `, ${far}` : ''}`} accessible={!side} key={i} style={styles.stop}>
            <View style={styles.rail}>
              <View style={[styles.mark, i === 0 ? styles.markPickup : isLast ? styles.markDrop : styles.markStop]} />
              {!isLast && <View style={styles.join} />}
            </View>
            <View style={[styles.fill, !isLast && styles.apart]}>
              <Label adjustsFontSizeToFit={false} style={styles.place}>
                {parts.name}
              </Label>
              {parts.rest !== '' && (
                <Label adjustsFontSizeToFit={false} style={styles.muted}>
                  {parts.rest}
                </Label>
              )}
            </View>
            {far !== undefined && <Label style={styles.far}>{far}</Label>}
            {side}
          </View>
        )
      })}
    </View>
  )
}

/** Four boxes for the code the customer tells. One hidden field lies over them, so the keyboard works as usual. */
export function CodeBoxes({ label, value, onChange, onDone }: { label: string; value: string; onChange: (code: string) => void; onDone: () => void }) {
  const [isFocused, setIsFocused] = useState(false)
  const field = useRef<TextInputInstance>(null)
  return (
    <View style={styles.code}>
      <View style={styles.fill}>
        <Label style={styles.place}>{label}</Label>
        <Label style={styles.muted}>Ask for 4 digits</Label>
      </View>
      <Pressable accessible={false} onPress={() => field.current?.focus()} style={styles.boxes}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.box, isFocused && i === Math.min(value.length, 3) && styles.boxNow]}>
            <Label style={styles.digit}>{value[i] ?? ''}</Label>
          </View>
        ))}
        <TextInput
          accessibilityLabel={label}
          caretHidden
          keyboardType="number-pad"
          maxLength={4}
          onBlur={() => setIsFocused(false)}
          onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
          onFocus={() => setIsFocused(true)}
          onSubmitEditing={onDone}
          ref={field}
          style={styles.hiddenField}
          value={value}
        />
      </Pressable>
    </View>
  )
}

/** Cash to take and what the driver earns, next to each other. */
export function Money({ left, right }: { left: { label: string; value: string }; right: { label: string; value: string } }) {
  return (
    <View style={styles.money}>
      {[left, right].map(({ label, value }, i) => (
        <View accessible key={label} style={[styles.sum, i === 1 && styles.sumRight]}>
          <Label style={styles.muted}>{label}</Label>
          <Label style={styles.sumText}>{value}</Label>
        </View>
      ))}
    </View>
  )
}

/**
 * The panel of a running job over its map. It is as high as what it says: the next place, whom to call, the money and
 * the one thing to do. Everything else waits under "Details".
 */
export function JobSheet({
  map,
  title,
  subtitle,
  steps,
  part,
  isSmall,
  onSmall,
  onWay,
  children,
  main,
  quiet,
  details,
  onRefresh,
}: {
  map: ReactNode
  title: string
  subtitle: string
  /** How many of the parts of the job are done. Undefined when it is over. */
  steps?: { done: number; of: string[] }
  /** Changes with every part of the job, which then starts at the top. */
  part: string
  isSmall: boolean
  onSmall: (isSmall: boolean) => void
  /** Opens the way in Google Maps. */
  onWay?: () => void
  children: ReactNode
  main: ReactNode
  quiet?: ReactNode
  details?: ReactNode
  onRefresh: () => Promise<unknown>
}) {
  const [room, setRoom] = useState(0)
  const [openFor, setOpenFor] = useState('')
  const pull = usePull(onRefresh)
  const isOpen = openFor === part
  // With the keyboard open there is only room for the code and the button.
  const isTight = room > 0 && room < 340
  const mapRoom = isTight ? 24 : room < 520 ? 76 : 130
  return (
    <KeyboardRoom>
      <View onLayout={(event) => setRoom(event.nativeEvent.layout.height)} style={styles.fill}>
        <View style={[styles.map, { minHeight: mapRoom }]}>{map}</View>
        <View style={[styles.sheet, room > 0 && { maxHeight: room - mapRoom + 20 }]}>
          {steps ? <Grip isSmall={isSmall} onPress={() => onSmall(!isSmall)} what="the job" /> : <View style={styles.noGrip} />}
          <View style={styles.top}>
            <View style={styles.fill}>
              <Label accessibilityRole="header" style={styles.title}>
                {title}
              </Label>
              {subtitle !== '' && (
                <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.subtitle}>
                  {subtitle}
                </Label>
              )}
            </View>
            {onWay && (
              <Pressable accessibilityHint="Opens Google Maps" accessibilityLabel="Show the way" accessibilityRole="button" onPress={onWay} style={({ pressed }) => [styles.way, pressed && styles.pressed]}>
                <Icon size={18} source={icons.navigate} tint={color.yellow} />
                <Label style={styles.wayText}>Navigate</Label>
              </Pressable>
            )}
          </View>
          {steps && (
            <View accessibilityLabel={`Step ${steps.done} of ${steps.of.length}: ${steps.of[steps.done - 1] ?? ''}`} accessible style={styles.steps}>
              {steps.of.map((name, i) => (
                <View key={name} style={[styles.step, i < steps.done && styles.stepDone]} />
              ))}
            </View>
          )}
          {!isSmall && (
            // A new key measures it again: Android keeps the old height when the content changes.
            <ScrollView contentContainerStyle={styles.content} key={`${part} ${isOpen}`} keyboardShouldPersistTaps="handled" refreshControl={pull} showsVerticalScrollIndicator={false} style={styles.scroll}>
              {children}
              {isOpen && details}
            </ScrollView>
          )}
          {!isSmall && (
            <View style={styles.foot}>
              {main}
              {(quiet || details) && !isTight && (
                <View style={styles.quietRow}>
                  {quiet}
                  {details && <QuietAct icon={icons.list} label={isOpen ? 'Less' : 'Details'} onPress={() => setOpenFor(isOpen ? '' : part)} />}
                </View>
              )}
            </View>
          )}
          {isSmall && <View style={styles.smallEnd} />}
        </View>
      </View>
    </KeyboardRoom>
  )
}

/** Whom the driver meets next, with the ways to reach them. */
export function Person({ name, what, children }: { name: string; what: string; children?: ReactNode }) {
  return (
    <View style={styles.person}>
      <View style={styles.fill}>
        <Label adjustsFontSizeToFit={false} style={styles.place}>
          {name}
        </Label>
        <Label adjustsFontSizeToFit={false} style={styles.muted}>
          {what}
        </Label>
      </View>
      {children}
    </View>
  )
}

/** A line between two groups of a card or panel. */
export const Line = () => <View style={styles.line} />

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.45 },
  muted: { color: color.textMuted, fontSize: 13, lineHeight: 18 },
  line: { backgroundColor: hairline, height: 1 },

  act: { alignItems: 'center', backgroundColor: color.white, borderColor: '#1B1A152E', borderRadius: 12, borderWidth: 1, height: 52, justifyContent: 'center', paddingHorizontal: 16 },
  main: { backgroundColor: color.yellow, borderColor: color.yellow },
  actText: { color: color.text, fontSize: 16, fontWeight: '600' },
  round: { alignItems: 'center', backgroundColor: color.page, borderColor: hairline, borderRadius: 22, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  count: { alignItems: 'center', backgroundColor: color.error, borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 4, position: 'absolute', right: -4, top: -4 },
  countText: { color: color.white, fontSize: 11, fontWeight: '600' },
  quiet: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8, height: 44, justifyContent: 'center' },
  quietText: { flexShrink: 1, fontSize: 14, fontWeight: '500' },
  quietRow: { flexDirection: 'row', gap: 4 },

  stop: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', paddingTop: 5, width: 12 },
  mark: { height: 12, width: 12 },
  markPickup: { borderColor: color.success, borderRadius: 6, borderWidth: 3.5 },
  markStop: { backgroundColor: color.textMuted, borderRadius: 4, height: 8, marginVertical: 2, width: 8 },
  markDrop: { backgroundColor: color.text, borderRadius: 2 },
  join: { backgroundColor: '#1B1A1533', flex: 1, marginBottom: -1, marginTop: 4, width: 2 },
  apart: { paddingBottom: 12 },
  place: { color: color.text, fontSize: 15, fontWeight: '600', lineHeight: 22 },
  far: { color: color.text, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '500', lineHeight: 22 },

  code: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  boxes: { flexDirection: 'row', gap: 8 },
  box: { alignItems: 'center', backgroundColor: color.field, borderColor: '#1B1A152E', borderRadius: 10, borderWidth: 1, height: 48, justifyContent: 'center', width: 42 },
  boxNow: { borderColor: color.text, borderWidth: 2 },
  digit: { color: color.text, fontSize: 21, fontVariant: ['tabular-nums'], fontWeight: '600' },
  hiddenField: { bottom: 0, left: 0, opacity: 0.01, position: 'absolute', right: 0, top: 0 },

  money: { backgroundColor: color.page, borderRadius: 12, flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 10 },
  sum: { flex: 1 },
  sumRight: { alignItems: 'flex-end' },
  sumText: { color: color.text, fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '600', lineHeight: 24 },

  map: { flex: 1 },
  sheet: { backgroundColor: color.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, boxShadow: '0px -2px 12px #14130F1F', flexShrink: 1, marginTop: -20, overflow: 'hidden' },
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingHorizontal: 16 },
  title: { color: color.text, fontSize: 20, fontWeight: '600', lineHeight: 26 },
  subtitle: { color: color.textMuted, fontSize: 14, lineHeight: 20 },
  way: { alignItems: 'center', backgroundColor: color.night, borderRadius: 12, flexDirection: 'row', gap: 8, height: 44, paddingHorizontal: 14 },
  wayText: { color: color.white, fontSize: 14, fontWeight: '600' },
  steps: { flexDirection: 'row', gap: 4, paddingHorizontal: 16, paddingTop: 12 },
  step: { backgroundColor: color.line, borderRadius: 2, flex: 1, height: 4 },
  stepDone: { backgroundColor: color.yellow },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 12, paddingHorizontal: 16, paddingTop: 16 },
  person: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 44 },
  // The tab bar lies over the last 22 points.
  foot: { gap: 4, paddingBottom: 26, paddingHorizontal: 16, paddingTop: 12 },
  noGrip: { height: 20 },
  smallEnd: { height: 40 },
})
