import { useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { placeParts, rupees } from './format'
import { Act, Line, RouteLine } from './jobParts'
import type { RouteStop } from './jobParts'
import { icons } from './modules/mobility/icons'
import { Problem } from './parts'
import { Icon, Label, color } from './ui'

/** A request the driver can take, the same for rides and deliveries. It can be made small. */
export function JobCard({
  kind,
  payPaise,
  trip,
  pays,
  stops,
  note = '',
  left,
  waited = '',
  isSmall,
  onSmall,
  busy,
  error,
  onAccept,
  onReject,
  more,
  children,
}: {
  /** What it is, such as "Ride, Mini Cab". */
  kind: string
  payPaise: number
  /** How long the job is, such as "7.4 km, 22 min". */
  trip: string
  /** Who pays, such as "Collect ₹220 cash". */
  pays: string
  stops: RouteStop[]
  /** What makes it different from others. */
  note?: string
  /** Seconds to answer, or 0. */
  left: number
  /** Said instead of the seconds once they are over. */
  waited?: string
  isSmall: boolean
  onSmall: (isSmall: boolean) => void
  busy: boolean
  error: string | undefined
  /** Undefined while the customer decides. */
  onAccept: (() => void) | undefined
  onReject: () => void
  /** Asking for a higher price. */
  more?: { choices: number[]; onAsk: (paise: number) => void } | undefined
  children?: ReactNode
}) {
  const [total] = useState(Math.max(1, left)) // the seconds it had when it came
  const first = stops[0]
  const last = stops.at(-1)
  const nameOf = (stop: RouteStop | undefined) => stop?.name ?? placeParts(stop?.address ?? '').name
  const isLate = left > 0 && left <= 10
  const time = (
    <Label style={[styles.time, isLate && styles.late, left === 0 && styles.waited]}>{left > 0 ? `${left} s` : waited}</Label>
  )
  return (
    <View style={styles.card}>
      <View style={styles.track}>
        <View style={[styles.run, isLate && styles.runLate, { transform: [{ scaleX: Math.min(1, left / total) }], transformOrigin: 'left' }]} />
      </View>
      <Pressable
        accessibilityLabel={`${kind}. You earn ${rupees(payPaise)}. ${nameOf(first)} to ${nameOf(last)}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: !isSmall }}
        onPress={() => onSmall(!isSmall)}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <Label style={styles.pay}>{rupees(payPaise)}</Label>
        <View style={styles.facts}>
          {isSmall ? (
            <>
              <Label adjustsFontSizeToFit={false} style={styles.strong}>
                {nameOf(first)} to {nameOf(last)}
              </Label>
              <Label adjustsFontSizeToFit={false} style={styles.muted}>
                {kind}
                {first?.far ? `, ${first.far} away` : ''}
              </Label>
            </>
          ) : (
            <>
              <Label adjustsFontSizeToFit={false} style={styles.strong}>
                {kind}
              </Label>
              <Label adjustsFontSizeToFit={false} style={styles.muted}>
                {trip}
              </Label>
            </>
          )}
        </View>
        {time}
        <View style={!isSmall && styles.turned}>
          <Icon size={18} source={icons.back} tint={color.textMuted} />
        </View>
      </Pressable>

      {!isSmall && (
        <View style={styles.body}>
          <Line />
          <RouteLine stops={stops} />
          <View style={styles.extra}>
            <View style={styles.money}>
              <Label style={styles.strong}>{pays}</Label>
              {more && more.choices.length > 0 && (
                <View style={styles.choices}>
                  <Label style={styles.muted}>Ask for</Label>
                  {more.choices.map((paise) => (
                    <Pressable
                      accessibilityLabel={`Ask for ${rupees(paise)} more`}
                      accessibilityRole="button"
                      disabled={busy}
                      hitSlop={{ bottom: 6, top: 6 }}
                      key={paise}
                      onPress={() => more.onAsk(paise)}
                      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
                    >
                      <Label style={styles.choiceText}>+{rupees(paise)}</Label>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
            {note !== '' && (
              <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.muted}>
                {note}
              </Label>
            )}
          </View>
          {children}
          <Problem text={error} />
          <View style={styles.acts}>
            <View style={styles.fill}>
              <Act disabled={busy} label="Reject" onPress={onReject} />
            </View>
            {onAccept && (
              <View style={styles.accept}>
                <Act busy={busy} kind="main" label="Accept" onPress={onAccept} />
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  muted: { color: color.textMuted, fontSize: 13, lineHeight: 18 },
  strong: { color: color.text, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  card: { backgroundColor: color.white, borderColor: '#1B1A151A', borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  track: { backgroundColor: '#1B1A150F', height: 3 },
  run: { backgroundColor: color.yellow, height: 3 },
  runLate: { backgroundColor: color.error },
  head: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10 },
  pay: { color: color.text, fontSize: 26, fontVariant: ['tabular-nums'], fontWeight: '600' },
  facts: { flex: 1 },
  time: { color: color.text, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  late: { color: color.error },
  waited: { color: color.textMuted, fontSize: 13, fontWeight: '500' },
  turned: { transform: [{ rotate: '180deg' }] },
  body: { gap: 12, paddingBottom: 16, paddingHorizontal: 16 },
  extra: { gap: 4 },
  // On a narrow phone the choices go to their own row.
  money: { alignItems: 'center', columnGap: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  choices: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { alignItems: 'center', borderColor: '#1B1A152E', borderRadius: 8, borderWidth: 1, height: 36, justifyContent: 'center', paddingHorizontal: 12 },
  choiceText: { color: color.text, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '500' },
  acts: { flexDirection: 'row', gap: 12 },
  accept: { flex: 1.8 },
})
