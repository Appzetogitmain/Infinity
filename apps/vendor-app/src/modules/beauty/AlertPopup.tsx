import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from 'react-native'
import { BellRing, Clock, X } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Choices, Input } from '../../ui'
import { useBack } from './parts'
import { colors, fs, serif } from './skin'
import { SlideToAccept } from './Slide'

const OTHER = 'other'

/** Something new over whatever page is open: a booking or an order. The owner slides to accept it, or rejects it with a reason. */
export function AlertPopup({ title, sub, left = '', reasons, rejectLabel, acceptLabel, startWithReason = false, busy, summary, children, onAccept, onReject, onView, onClose }: {
  title: string
  sub: string
  /** How long the salon still has to answer. */
  left?: string
  /** Why it can be rejected. The customer sees it. */
  reasons: readonly string[]
  rejectLabel: string
  /** Undefined: there is nothing to accept. */
  acceptLabel: string | undefined
  startWithReason?: boolean
  busy: boolean
  /** Stays while the reason is chosen. The children leave. */
  summary: ReactNode
  children: ReactNode
  onAccept: () => Promise<boolean>
  onReject: (reason: string) => Promise<boolean>
  onView: () => void
  onClose: () => void
}) {
  const { top, bottom } = useSafeAreaInsets()
  const [isRefusing, setRefusing] = useState(startWithReason)
  const [picked, setPicked] = useState<string>()
  const [own, setOwn] = useState('')
  const [rise] = useState(() => new Animated.Value(0))
  const [pulse] = useState(() => new Animated.Value(0))
  const back = useCallback(() => (isRefusing ? setRefusing(false) : onClose()), [isRefusing, onClose])
  useBack(back)

  useEffect(() => {
    const beat = Animated.loop(Animated.timing(pulse, { duration: 1300, toValue: 1, useNativeDriver: true }))
    let isGone = false
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((isStill) => {
      if (isGone) return
      if (isStill) return rise.setValue(1)
      Animated.spring(rise, { friction: 10, tension: 60, toValue: 1, useNativeDriver: true }).start()
      beat.start()
    })
    return () => {
      isGone = true
      beat.stop()
    }
  }, [pulse, rise])

  const reason = (picked === OTHER ? own : picked ?? '').trim()

  return (
    <View accessibilityViewIsModal style={popup.wrap}>
      <Animated.View style={[popup.scrim, { opacity: rise }]} />
      <Animated.View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={[popup.sheet, { marginTop: top + 16, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [700, 0] }) }] }]}>
        <View style={popup.band}>
          <View style={popup.bellBox}>
            <Animated.View style={[popup.halo, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] }) }] }]} />
            <View style={popup.bell}><BellRing color={colors.deep} size={20} /></View>
          </View>
          <View style={popup.grow}>
            <NativeText accessibilityRole="header" numberOfLines={1} style={popup.title}>{title}</NativeText>
            <NativeText numberOfLines={1} style={popup.sub}>{sub}</NativeText>
          </View>
          <Pressable accessibilityLabel="Close and stop ringing" accessibilityRole="button" hitSlop={8} onPress={onClose} style={popup.close}><X color={colors.white} size={18} /></Pressable>
        </View>
        {left !== '' && (
          <View style={popup.left}>
            <Clock color={colors.goldInk} size={15} />
            <NativeText style={popup.leftText}>Answer within <NativeText style={popup.leftTime}>{left}</NativeText></NativeText>
          </View>
        )}

        <ScrollView contentContainerStyle={popup.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={popup.scroll}>
          {summary}
          {!isRefusing && children}
          {isRefusing && (
            <>
              <Choices label="Why? The customer sees this." onPress={setPicked} options={[...reasons.map((one) => [one, one] as const), [OTHER, 'Another reason']]} value={picked} />
              {picked === OTHER && <Input autoFocus label="Your reason" maxLength={300} onChangeText={setOwn} value={own} />}
              <NativeText style={popup.small}>Anything already paid goes back to the customer.</NativeText>
            </>
          )}
        </ScrollView>

        <View style={[popup.foot, { paddingBottom: Math.max(bottom, 14) }]}>
          {isRefusing ? (
            <View style={popup.row}>
              <View style={popup.grow}><Button disabled={busy} label="Back" onPress={() => setRefusing(false)} tone="soft" /></View>
              <View style={popup.wide}><Button busy={busy} disabled={reason.length < 3} label={rejectLabel} onPress={() => void onReject(reason)} tone="danger" /></View>
            </View>
          ) : (
            <>
              {acceptLabel ? <SlideToAccept busy={busy} label={acceptLabel} onDone={onAccept} /> : <Button label="Okay, got it" onPress={onClose} />}
              <View style={popup.row}>
                <View style={popup.grow}><Button disabled={busy} label="Reject" onPress={() => setRefusing(true)} tone="danger" /></View>
                <View style={popup.grow}><Button disabled={busy} label="View details" onPress={onView} tone="soft" /></View>
              </View>
            </>
          )}
        </View>
      </Animated.View>
    </View>
  )
}

export const popup = StyleSheet.create({
  wrap: { inset: 0, justifyContent: 'flex-end', overflow: 'hidden', position: 'absolute', zIndex: 30 },
  scrim: { backgroundColor: 'rgba(6, 28, 18, 0.66)', inset: 0, position: 'absolute' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, flexShrink: 1, overflow: 'hidden' },
  band: { alignItems: 'center', backgroundColor: colors.deep, flexDirection: 'row', gap: 14, paddingHorizontal: 18, paddingVertical: 18 },
  bellBox: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  halo: { backgroundColor: colors.goldOn, borderRadius: 22, height: 44, position: 'absolute', width: 44 },
  bell: { alignItems: 'center', backgroundColor: colors.goldOn, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  grow: { flex: 1 },
  wide: { flex: 1.6 },
  title: { ...serif, color: colors.white, fontSize: 21 },
  sub: { color: 'rgba(255,255,255,0.78)', fontSize: fs.secondary, marginTop: 2 },
  close: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  left: { alignItems: 'center', backgroundColor: colors.sand, flexDirection: 'row', gap: 7, justifyContent: 'center', paddingVertical: 9 },
  leftText: { color: colors.goldInk, fontSize: fs.body },
  leftTime: { fontVariant: ['tabular-nums'], fontWeight: '800' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: 14, padding: 18 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  name: { ...serif, color: colors.text, fontSize: 19 },
  place: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 3 },
  small: { color: colors.textSecondary, fontSize: fs.body, lineHeight: 18 },
  when: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13 },
  day: { color: colors.primary, fontSize: fs.section, fontWeight: '800' },
  time: { color: colors.deep, fontSize: fs.section, fontVariant: ['tabular-nums'], fontWeight: '700' },
  items: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, gap: 12, padding: 16 },
  item: { color: colors.text, fontSize: 15, fontWeight: '700' },
  total: { borderTopColor: colors.border, borderTopWidth: 1, paddingTop: 12 },
  amount: { color: colors.primary, fontSize: 22, fontVariant: ['tabular-nums'], fontWeight: '800' },
  warn: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: 14, flexDirection: 'row', gap: 8, padding: 12 },
  warnText: { color: colors.danger, flex: 1, fontSize: fs.body, fontWeight: '600' },
  foot: { backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1, gap: 12, paddingHorizontal: 18, paddingTop: 14 },
})
