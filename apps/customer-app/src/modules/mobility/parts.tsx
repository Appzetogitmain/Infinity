/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Label, Text, color, themed, tone } from '../../ui'
import type { Place } from '@shared/contracts/mobility'
import { rupees } from './model'

export const icons = {
  add: require('./images/user-plus.png'),
  auto: require('./images/car-taxi-front.png'),
  bike: require('./images/person-cycling.png'),
  calendar: require('./images/calendar-clock.png'),
  car: require('./images/car.png'),
  cash: require('./images/banknote.png'),
  chat: require('./images/message-circle.png'),
  check: require('../../images/check.png'),
  chevron: require('../../images/chevron.png'),
  clock: require('./images/clock.png'),
  close: require('./images/x.png'),
  coupon: require('./images/ticket-percent.png'),
  cover: require('./images/shield-check.png'),
  gift: require('./images/gift.png'),
  help: require('./images/headset.png'),
  history: require('./images/history.png'),
  house: require('./images/house.png'),
  key: require('./images/key-round.png'),
  locate: require('./images/locate-fixed.png'),
  map: require('./images/map-pinned.png'),
  minus: require('./images/minus.png'),
  parcel: require('./images/package.png'),
  phone: require('./images/phone.png'),
  pin: require('../../images/pin.png'),
  plus: require('./images/plus.png'),
  route: require('./images/route.png'),
  search: require('../../images/search.png'),
  send: require('./images/send.png'),
  sos: require('./images/siren.png'),
  star: require('./images/star.png'),
  swap: require('./images/arrow-up-down.png'),
  trash: require('./images/trash-2.png'),
  wallet: require('./images/wallet.png'),
  work: require('./images/briefcase.png'),
  arrow: require('../../images/arrow.png'),
  bill: require('./images/receipt-text.png'),
  card: require('./images/credit-card.png'),
  edit: require('../../images/edit.png'),
  idea: require('./images/lightbulb.png'),
  info: require('./images/info.png'),
  less: require('./images/trending-down.png'),
  lock: require('./images/lock.png'),
  more: require('./images/trending-up.png'),
  navigate: require('./images/navigation.png'),
  person: require('./images/user.png'),
  reset: require('./images/rotate-ccw.png'),
  seen: require('./images/check-check.png'),
  share: require('./images/share-2.png'),
  starred: require('./images/star-filled.png'),
} as const satisfies Record<string, number>

/** Text of any length. `Label` is for one line that shrinks to fit. */
export const Words = ({ style, children }: { style?: StyleProp<TextStyle>; children: ReactNode }) => (
  <Text maxFontSizeMultiplier={1.2} style={[text.body, style]}>
    {children}
  </Text>
)

/** What the back button of the phone does while this shows. What opened last wins. */
export function useBack(onBack: () => void) {
  const latest = useRef(onBack)
  useEffect(() => {
    latest.current = onBack
  }, [onBack])
  useEffect(() => {
    // Listens once: listening again on every change would take over from a page that opened later.
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current()
      return true
    })
    return () => button.remove()
  }, [])
}

/** A page that slides in over the one before it. */
export function Page({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions()
  const shown = useAnimatedValue(0)
  useEffect(() => {
    Animated.timing(shown, { duration: 240, toValue: 1, useNativeDriver: true }).start()
  }, [shown])
  const translateX = shown.interpolate({ inputRange: [0, 1], outputRange: [width, 0] })
  return <Animated.View style={[styles.page, { transform: [{ translateX }] }]}>{children}</Animated.View>
}

export function Header({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.header, { paddingTop: top + 8 }]}>
      <IconButton icon={icons.chevron} label="Back" onPress={onBack} style={styles.back} />
      <Label accessibilityRole="header" style={styles.headerTitle}>
        {title}
      </Label>
      {right}
    </View>
  )
}

export function IconButton({
  icon,
  label,
  onPress,
  tint = color.navy,
  style,
}: {
  icon: number
  label: string
  onPress: () => void
  tint?: string
  style?: ViewStyle
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, style, pressed && styles.pressed]}
    >
      <Icon size={21} source={icon} tint={tint} />
    </Pressable>
  )
}

export function Chip({ label, on = false, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}
    >
      <Text maxFontSizeMultiplier={1.2} style={[styles.chipText, on && styles.chipTextOn]}>
        {label}
      </Text>
    </Pressable>
  )
}

/** A row of chips that scrolls sideways to the edges of the screen. */
export const Chips = ({ children }: { children: ReactNode }) => (
  <ScrollView
    contentContainerStyle={styles.chips}
    horizontal
    keyboardShouldPersistTaps="handled"
    showsHorizontalScrollIndicator={false}
    style={styles.chipRow}
  >
    {children}
  </ScrollView>
)

export function TextLink({ label, onPress, tint = color.purple }: { label: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
      <Label style={[styles.link, { color: tint }]}>{label}</Label>
    </Pressable>
  )
}

const PALE = '#8A99A3'

export function Field({ label, error, style, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={style}>
      <Label style={styles.fieldLabel}>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        cursorColor={color.purple}
        maxFontSizeMultiplier={1.2}
        placeholderTextColor={PALE}
        style={[styles.field, error ? styles.fieldWrong : undefined]}
        {...props}
      />
      {error ? <Words style={styles.fieldError}>{error}</Words> : null}
    </View>
  )
}

/** Slides up from the bottom. The back button and a tap above it close it. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <Modal animationType="slide" navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent transparent visible>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetPage}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.sheetSpace} />
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 16 }]}>
          <View style={styles.sheetTop}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={styles.sheetTitle}>
              {title}
            </Text>
            <IconButton icon={icons.close} label="Close" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

/** A round button that lies on the map. */
export const Floating = ({ style, ...props }: Parameters<typeof IconButton>[0]) => (
  <IconButton {...props} style={{ backgroundColor: color.white, borderRadius: 22, boxShadow: '0px 2px 8px #00001A33', height: 44, width: 44, ...style }} />
)

/** The grey shape of something that is still loading. */
export function Skeleton({ width, height, style }: { width: number | `${number}%`; height: number; style?: ViewStyle }) {
  const glow = useAnimatedValue(1)
  useEffect(() => {
    const pulse = (toValue: number) => Animated.timing(glow, { duration: 650, toValue, useNativeDriver: true })
    const loop = Animated.loop(Animated.sequence([pulse(0.45), pulse(1)]))
    loop.start()
    return () => loop.stop()
  }, [glow])
  return <Animated.View style={[{ backgroundColor: color.line, borderRadius: Math.min(12, height / 2), height, opacity: glow, width }, style]} />
}

/** One choice of several, with a ring at its end. */
export function Choice({
  icon,
  title,
  body,
  on,
  disabled = false,
  role = 'radio',
  onPress,
}: {
  icon?: number
  title: string
  body?: string
  on: boolean
  disabled?: boolean
  role?: 'radio' | 'checkbox'
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, on && styles.choiceOn, (pressed || disabled) && styles.pressed]}
    >
      {icon !== undefined && <Icon size={20} source={icon} tint={color.text} />}
      <View style={box.fill}>
        <Words style={styles.choiceText}>{title}</Words>
        {body ? <Words style={text.small}>{body}</Words> : null}
      </View>
      <View style={[styles.ring, on && styles.ringOn]}>{on && <View style={styles.ringDot} />}</View>
    </Pressable>
  )
}

/** Green to red, with every stop on the way. */
export function Way({ pickup, stops = [], drop, names }: { pickup: Place; stops?: Place[]; drop: Place; names?: [pickup: string, drop: string] }) {
  const place = (address: string, name?: string) => (
    <View key={`${name}${address}`}>
      {name !== undefined && <Words style={styles.wayName}>{name}</Words>}
      <Words style={styles.wayPlace}>{address}</Words>
    </View>
  )
  return (
    <View style={styles.way}>
      <View style={styles.wayLine}>
        <View style={[styles.wayDot, { backgroundColor: color.success }]} />
        <View style={styles.wayRoad} />
        <View style={[styles.wayDot, { backgroundColor: color.red }]} />
      </View>
      <View style={styles.wayPlaces}>
        {place(pickup.address, names?.[0])}
        {stops.map((stop, i) => place(names ? stop.address : `Stop ${i + 1}: ${stop.address}`, names && `Stop ${i + 1}`))}
        {place(drop.address, names?.[1])}
      </View>
    </View>
  )
}

/** The first letter of someone, in a circle. */
export const Avatar = ({ name, size = 52 }: { name: string; size?: number }) => (
  <View style={[styles.avatar, { borderRadius: size / 2, height: size, width: size }]}>
    <Label style={styles.avatarText}>{(name.trim()[0] ?? '?').toUpperCase()}</Label>
  </View>
)

export const Plate = ({ children }: { children: string }) => (
  <View style={styles.plate}>
    <Label style={styles.plateText}>{children}</Label>
  </View>
)

/** A quiet button with an icon, for things beside the main one. */
export function Side({ icon, label, tint = color.text, disabled = false, onPress }: { icon: number; label: string; tint?: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.side, (pressed || disabled) && styles.pressed]}>
      <Icon size={18} source={icon} tint={tint} />
      <Label style={[styles.sideText, { color: tint }]}>{label}</Label>
    </Pressable>
  )
}

/** What a list shows while it loads, when it failed and when it is empty. */
export function Notice({
  icon = icons.route,
  title,
  body,
  action,
}: {
  icon?: number
  title: string
  body?: string
  action?: { label: string; onPress: () => void }
}) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.notice}>
      <View style={styles.noticeIcon}>
        <Icon size={30} source={icon} tint={color.purple} />
      </View>
      <Words style={styles.noticeTitle}>{title}</Words>
      {body ? <Words style={styles.noticeBody}>{body}</Words> : null}
      {action && (
        <Pressable accessibilityRole="button" onPress={action.onPress} style={({ pressed }) => [styles.noticeButton, pressed && styles.pressed]}>
          <Label style={styles.noticeButtonText}>{action.label}</Label>
        </Pressable>
      )}
    </View>
  )
}

export const Loading = () => (
  <View accessibilityLabel="Loading" accessible style={styles.notice}>
    <ActivityIndicator color={color.purple} size="large" />
  </View>
)

export const Failed = ({ error, onRetry }: { error: string; onRetry: () => void }) => (
  <Notice action={{ label: 'Try again', onPress: onRetry }} body={error} title="Could not load this" />
)

/** One line of a list that opens or chooses something. */
export function Row({
  icon,
  title,
  body,
  right,
  on = false,
  role = 'button',
  onPress,
}: {
  icon?: number
  title: string
  body?: string
  right?: ReactNode
  on?: boolean
  role?: 'button' | 'radio' | 'checkbox'
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'button' ? {} : { checked: on }}
      onPress={onPress}
      style={({ pressed }) => [box.card, box.row, on && styles.rowOn, pressed && styles.pressed]}
    >
      {icon !== undefined && <Icon size={22} source={icon} tint={color.purple} />}
      <View style={box.fill}>
        <Words style={text.strong}>{title}</Words>
        {body ? <Words>{body}</Words> : null}
      </View>
      {typeof right === 'string' ? <Label style={text.strong}>{right}</Label> : right}
    </Pressable>
  )
}

/** The lines of a bill that are not 0, and what they add up to. */
export function Bill({ name: title = 'Bill', lines, totalPaise, total = 'Total' }: { name?: string; lines: [string, number][]; totalPaise: number; total?: string }) {
  return (
    <View style={box.card}>
      <Label style={text.strong}>{title}</Label>
      {lines
        .filter(([, paise]) => paise !== 0)
        .map(([name, paise]) => (
          <View key={name} style={box.between}>
            <Words>{name}</Words>
            <Words style={paise < 0 ? styles.good : styles.amount}>{rupees(paise)}</Words>
          </View>
        ))}
      <View style={[box.between, styles.total]}>
        <Label style={text.title}>{total}</Label>
        <Label style={text.title}>{rupees(totalPaise)}</Label>
      </View>
    </View>
  )
}

/** Stays at the bottom, with what went wrong above the button. */
export function Footer({ error = '', children }: { error?: string; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
      {error !== '' && (
        <View accessibilityLiveRegion="polite">
          <Words style={text.error}>{error}</Words>
        </View>
      )}
      {children}
    </View>
  )
}

export const text = themed(() => ({
  body: { color: color.textMuted, fontSize: 13.5, lineHeight: 19 },
  strong: { color: color.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  title: { color: color.text, fontSize: 18, fontWeight: '800', lineHeight: 25 },
  small: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: color.error, fontSize: 13, lineHeight: 18 },
}))

export const box = themed(() => ({
  card: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 14,
  },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  between: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  fill: { flex: 1 },
  content: { gap: 14, padding: 16 },
  gap: { gap: 10 },
  wrap: { flexWrap: 'wrap' },
}))

const styles = themed(() => ({
  pressed: { opacity: 0.6 },
  choice: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  choiceOn: { backgroundColor: color.field, borderColor: color.brand },
  choiceText: { color: color.text, fontSize: 14.5, fontWeight: '600' },
  ring: { alignItems: 'center', borderColor: '#9AA8B1', borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 },
  ringOn: { borderColor: color.brand },
  ringDot: { backgroundColor: color.brand, borderRadius: 5, height: 10, width: 10 },
  way: { flexDirection: 'row', gap: 12 },
  wayLine: { alignItems: 'center', paddingVertical: 5 },
  wayDot: { borderRadius: 5, height: 10, width: 10 },
  wayRoad: { backgroundColor: color.line, flex: 1, marginVertical: 3, width: 2 },
  wayPlaces: { flex: 1, gap: 14 },
  wayName: { color: color.textMuted, fontSize: 11.5, fontWeight: '700' },
  wayPlace: { color: color.text, fontSize: 14, fontWeight: '500', lineHeight: 19 },
  avatar: { alignItems: 'center', backgroundColor: color.brand, justifyContent: 'center' },
  avatarText: { color: color.white, fontSize: 20, fontWeight: '700' },
  plate: { alignSelf: 'flex-start', borderColor: color.text, borderRadius: 7, borderWidth: 1.5, paddingHorizontal: 8, paddingVertical: 2 },
  plateText: { color: color.text, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.8 },
  side: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 24,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  sideText: { fontSize: 14, fontWeight: '700' },
  page: { backgroundColor: color.page, inset: 0, position: 'absolute' },

  header: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 8,
    paddingHorizontal: 12,
  },
  back: { transform: [{ rotate: '90deg' }] },
  headerTitle: { color: color.text, flex: 1, fontSize: 18, fontWeight: '800' },
  iconButton: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },

  chipRow: { flexGrow: 0, marginHorizontal: -16 },
  chips: { gap: 8, paddingHorizontal: 16 },
  chip: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 15,
  },
  chipOn: { backgroundColor: color.purple, borderColor: color.purple },
  chipText: { color: color.navy, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: color.white },

  rowOn: { backgroundColor: color.field, borderColor: color.purple },
  good: { color: color.success, fontWeight: '600' },
  amount: { color: color.navy, fontWeight: '600' },
  total: { borderTopColor: color.line, borderTopWidth: 1, paddingTop: 10 },
  footer: {
    backgroundColor: color.white,
    borderTopColor: color.line,
    borderTopWidth: 1,
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },

  link: { fontSize: 13.5, fontWeight: '700' },
  fieldLabel: { color: color.textMuted, fontSize: 12.5, fontWeight: '600', marginBottom: 5 },
  field: {
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 14,
    borderWidth: 1,
    color: color.text,
    fontSize: 15,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  fieldWrong: { borderColor: color.error },
  fieldError: { color: color.error, fontSize: 12.5, marginTop: 4 },

  sheetPage: { backgroundColor: '#00001A80', flex: 1 },
  sheetSpace: { flex: 1, minHeight: 80 },
  sheet: {
    backgroundColor: color.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    flexShrink: 1,
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  sheetTop: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  sheetTitle: { color: color.text, flex: 1, fontSize: 19, fontWeight: '800' },
  sheetContent: { gap: 12, paddingBottom: 6 },

  notice: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 48 },
  noticeIcon: {
    alignItems: 'center',
    backgroundColor: tone('#E1F6EF'),
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: 6,
    width: 64,
  },
  noticeTitle: { color: color.text, fontSize: 16.5, fontWeight: '700', lineHeight: 23, textAlign: 'center' },
  noticeBody: { textAlign: 'center' },
  noticeButton: {
    backgroundColor: color.purple,
    borderRadius: 14,
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 22,
  },
  noticeButtonText: { color: color.white, fontSize: 14.5, fontWeight: '700' },
}))
