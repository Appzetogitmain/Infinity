/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type {
  DimensionValue,
  GestureResponderEvent,
  ImageStyle,
  PressableProps,
  StyleProp,
  TextInputProps,
  TextStyle,
  ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { photoUrl } from '../api'
import { Button, Icon, Label, color } from '../ui'
import { rupees } from './format'
import { messageOf } from './useLoad'

export const icons = {
  bag: require('./images/bag.png'),
  bike: require('./images/bike.png'),
  chevron: require('../images/chevron.png'),
  check: require('../images/check.png'),
  clock: require('./images/clock.png'),
  close: require('./images/close.png'),
  coupon: require('./images/coupon.png'),
  heart: require('./images/heart.png'),
  heartFull: require('./images/heart-full.png'),
  house: require('./images/house.png'),
  locate: require('./images/locate.png'),
  minus: require('./images/minus.png'),
  person: require('../images/person.png'),
  phone: require('./images/phone.png'),
  pin: require('../images/pin.png'),
  plus: require('./images/plus.png'),
  receipt: require('./images/receipt.png'),
  search: require('../images/search.png'),
  star: require('./images/star.png'),
  store: require('./images/store.png'),
  trash: require('./images/trash.png'),
  utensils: require('./images/utensils.png'),
  wallet: require('./images/wallet.png'),
  work: require('./images/work.png'),
} as const satisfies Record<string, number>

/** Text of any length. `Label` is for one line that shrinks to fit. */
export const Words = ({ style, children }: { style?: StyleProp<TextStyle>; children: ReactNode }) => (
  <Text maxFontSizeMultiplier={1.2} style={[text.body, style]}>
    {children}
  </Text>
)

/** A page that slides in over the one before it. With `isStill` it is there at once. */
export function Page({ children, isStill = false }: { children: ReactNode; isStill?: boolean }) {
  const { width } = useWindowDimensions()
  const shown = useAnimatedValue(isStill ? 1 : 0)
  useEffect(() => {
    if (!isStill) Animated.timing(shown, { duration: 240, toValue: 1, useNativeDriver: true }).start()
  }, [isStill, shown])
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

/** A photo, or a drawing when there is none or it does not load. */
export function Photo({
  uri,
  style,
  icon = icons.utensils,
}: {
  uri: string
  style: StyleProp<ImageStyle & ViewStyle>
  icon?: number
}) {
  const [failed, setFailed] = useState('')
  if (uri && failed !== uri) {
    return <Image onError={() => setFailed(uri)} source={{ uri: photoUrl(uri) }} style={style as StyleProp<ImageStyle>} />
  }
  return (
    <View style={[style as StyleProp<ViewStyle>, styles.noPhoto]}>
      <Icon size={26} source={icon} tint="#A99BE0" />
    </View>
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

export function Stepper({
  quantity,
  name,
  onStep,
}: {
  quantity: number
  name: string
  onStep: (by: 1 | -1) => void
}) {
  return (
    <View style={styles.stepper}>
      <Pressable accessibilityLabel={`One less ${name}`} accessibilityRole="button" hitSlop={6} onPress={() => onStep(-1)} style={styles.step}>
        <Icon size={16} source={icons.minus} tint={color.white} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={styles.quantity}>
        {quantity}
      </Text>
      <Pressable accessibilityLabel={`One more ${name}`} accessibilityRole="button" hitSlop={6} onPress={() => onStep(1)} style={styles.step}>
        <Icon size={16} source={icons.plus} tint={color.white} />
      </Pressable>
    </View>
  )
}

export function TextLink({ label, onPress, tint = color.purple }: { label: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
      <Label style={[styles.link, { color: tint }]}>{label}</Label>
    </Pressable>
  )
}

export function Field({ label, error, style, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={style}>
      <Label style={styles.fieldLabel}>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        cursorColor={color.purple}
        maxFontSizeMultiplier={1.2}
        placeholderTextColor="#A9A4C9"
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

/** What a list shows while it loads, when it failed and when it is empty. */
export function Notice({
  icon = icons.utensils,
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

/** Always in reach at the bottom while there is something in the cart. */
export function CartBar({ count, paise, name, onPress }: { count: number; paise: number; name: string; onPress: () => void }) {
  const { bottom } = useSafeAreaInsets()
  if (!count) return null
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.cartBar, { bottom: bottom + 12 }, pressed && styles.pressed]}
    >
      <View style={styles.fill}>
        <Label style={styles.cartCount}>
          {count} {count === 1 ? 'item' : 'items'} · {rupees(paise)}
        </Label>
        <Label style={styles.cartName}>{name}</Label>
      </View>
      <Label style={styles.cartAction}>View cart</Label>
      <Icon size={18} source={icons.bag} tint={color.white} />
    </Pressable>
  )
}

/** The order that is on its way, one tap from its page. */
export function LiveBar({ title, body, icon, raised, onPress }: { title: string; body: string; icon: number; raised: boolean; onPress: () => void }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.live, { bottom: bottom + (raised ? 80 : 12) }, pressed && styles.pressed]}
    >
      <Icon size={22} source={icon} tint={color.purple} />
      <View style={styles.fill}>
        <Label style={text.strong}>{title}</Label>
        <Label style={text.small}>{body}</Label>
      </View>
      <Label style={styles.track}>Track</Label>
    </Pressable>
  )
}

/** The top of a module: back to home, the address, the orders and a search box. */
export function TopBar({
  address,
  note,
  onClose,
  onAddress,
  onOrders,
  ordersLabel = 'Your orders',
  search,
}: {
  address: { label: string; line: string; city: string } | undefined
  /** Shown while there is no address. */
  note: string
  onClose: () => void
  onAddress: () => void
  onOrders: () => void
  ordersLabel?: string
  search?: { label: string; value: string; onChange: (value: string) => void; editable: boolean }
}) {
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.top, { paddingTop: top + 8 }]}>
      <View style={box.row}>
        <IconButton icon={icons.chevron} label="Back to home" onPress={onClose} style={styles.back} />
        <Pressable
          accessibilityLabel={`Deliver to ${address?.line ?? 'no address yet'}. Change`}
          accessibilityRole="button"
          onPress={onAddress}
          style={box.fill}
        >
          <View style={styles.place}>
            <Icon size={17} source={icons.pin} tint={color.purple} />
            <Label style={styles.placeName}>{address ? address.label || 'Deliver to' : 'Add address'}</Label>
            <Icon size={15} source={icons.chevron} tint={color.textMuted} />
          </View>
          <Label numberOfLines={1} style={text.small}>
            {address ? `${address.line}, ${address.city}` : note}
          </Label>
        </Pressable>
        <IconButton icon={icons.receipt} label={ordersLabel} onPress={onOrders} />
      </View>
      {search && <SearchBox {...search} />}
    </View>
  )
}

export function SearchBox({ label, value, onChange, editable }: { label: string; value: string; onChange: (value: string) => void; editable: boolean }) {
  return (
    <View style={styles.search}>
      <Icon size={20} source={icons.search} tint={color.textMuted} />
      <TextInput
        accessibilityLabel={label}
        cursorColor={color.purple}
        editable={editable}
        maxFontSizeMultiplier={1.2}
        maxLength={60}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={color.textMuted}
        returnKeyType="search"
        style={styles.searchInput}
        value={value}
      />
      {value !== '' && <IconButton icon={icons.close} label="Clear search" onPress={() => onChange('')} style={styles.clear} />}
    </View>
  )
}

/** The button of a page that stays at the bottom, with what is wrong above it. */
export function Footer({ problem, children }: { problem: string; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
      {problem !== '' && (
        <View accessibilityLiveRegion="polite">
          <Words style={text.error}>{problem}</Words>
        </View>
      )}
      {children}
    </View>
  )
}

/** Name and amount on every line that is not zero, then the total. */
export function BillCard({
  lines,
  totalPaise,
  free,
  isOld = false,
  total = 'To pay',
}: {
  lines: [name: string, paise: number][]
  totalPaise: number
  /** A fee that was waived, to show it struck through. */
  free?: [name: string, paise: number]
  isOld?: boolean
  total?: string
}) {
  return (
    <View style={[box.card, isOld && styles.old]}>
      <Label style={text.strong}>Bill</Label>
      {lines
        .filter(([, paise]) => paise !== 0)
        .map(([name, paise]) => (
          <View key={name} style={box.between}>
            <Words>{name}</Words>
            <Words style={paise < 0 ? styles.good : styles.amount}>{rupees(paise)}</Words>
          </View>
        ))}
      {free && free[1] > 0 && (
        <View style={box.between}>
          <Words>{free[0]}</Words>
          <Words style={styles.good}>
            Free <Words style={styles.struck}>{rupees(free[1])}</Words>
          </Words>
        </View>
      )}
      <View style={[box.between, styles.total]}>
        <Label style={text.title}>{total}</Label>
        <Label style={text.title}>{rupees(totalPaise)}</Label>
      </View>
    </View>
  )
}

/** How far something is: bars that fill up. `step` below 0 shows nothing. */
export function Steps({ names, step }: { names: readonly string[]; step: number }) {
  if (step < 0) return null
  return (
    <View style={styles.steps}>
      {names.map((name, i) => (
        <View key={name} style={styles.stepOne}>
          <View style={[styles.stepBar, i <= step && styles.stepDone]} />
          <Label style={[styles.stepName, i <= step && styles.stepNameDone]}>{name}</Label>
        </View>
      ))}
    </View>
  )
}

/** A code the customer tells someone, large enough to read out. */
export function CodeCard({ title, body, code }: { title: string; body: string; code: string }) {
  return (
    <View style={[box.card, box.row, styles.code]}>
      <View style={box.fill}>
        <Label style={styles.codeTitle}>{title}</Label>
        <Words style={styles.codeText}>{body}</Words>
      </View>
      <Label accessibilityLabel={code.split('').join(' ')} style={styles.codeNumber}>
        {code}
      </Label>
    </View>
  )
}

/** Asks why before something is cancelled. `onCancel` throws when the server refuses. */
export function CancelSheet({
  reasons,
  label,
  onClose,
  onCancel,
}: {
  reasons: readonly string[]
  /** "Cancel order" */
  label: string
  onClose: () => void
  onCancel: (reason: string) => Promise<unknown>
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cancel = async () => {
    setBusy(true)
    try {
      await onCancel(reason)
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet
      footer={<Button busy={busy} disabled={!reason} icon={icons.close} label={label} onPress={() => void cancel()} />}
      onClose={onClose}
      title="Why are you cancelling?"
    >
      <View accessibilityRole="radiogroup">
        {reasons.map((name) => (
          <Option key={name} label={name} on={name === reason} onPress={() => setReason(name)} role="radio" />
        ))}
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

export function Option({
  label,
  price,
  on,
  role,
  onPress,
}: {
  label: string
  price?: string
  on: boolean
  role: 'radio' | 'checkbox'
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={price ? `${label}, ${price}` : label}
      accessibilityRole={role}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={styles.option}
    >
      <View style={[styles.box, role === 'radio' && styles.round, on && styles.boxOn]}>
        {on && <Icon size={14} source={icons.check} tint={color.white} />}
      </View>
      <Words style={styles.optionName}>{label}</Words>
      {price && <Label style={styles.optionPrice}>{price}</Label>}
    </Pressable>
  )
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** Something to tap that gets a little smaller under the finger. `bounce` springs back, for "add" buttons. */
export function Press({
  style,
  bounce = false,
  onPress,
  children,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; bounce?: boolean; children?: ReactNode }) {
  const scale = useAnimatedValue(1)
  const bounced = useRef(0)
  const to = (toValue: number, duration: number) =>
    Animated.timing(scale, { duration, toValue, useNativeDriver: true }).start()
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      onPress={(event: GestureResponderEvent) => {
        if (bounce) {
          bounced.current = Date.now()
          Animated.sequence([
            Animated.timing(scale, { duration: 70, toValue: 0.8, useNativeDriver: true }),
            Animated.spring(scale, { friction: 4, tension: 220, toValue: 1, useNativeDriver: true }),
          ]).start()
        }
        onPress?.(event)
      }}
      onPressIn={() => to(0.96, 90)}
      onPressOut={() => {
        if (Date.now() - bounced.current > 400) to(1, 120)
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  )
}

/** A grey block in the shape of what is loading, with light moving over it. */
export function Skeleton({
  width = '100%',
  height,
  radius = 16,
  shade = color.line,
  style,
}: {
  width?: DimensionValue
  height: number
  radius?: number
  /** The colour of the block. */
  shade?: string
  style?: StyleProp<ViewStyle>
}) {
  const at = useAnimatedValue(0)
  const [wide, setWide] = useState(0)
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(at, { duration: 1200, easing: Easing.inOut(Easing.quad), toValue: 1, useNativeDriver: true })
    )
    loop.start()
    return () => loop.stop()
  }, [at])
  const band = Math.max(wide * 0.6, 60)
  return (
    <View
      aria-hidden
      onLayout={(event) => setWide(event.nativeEvent.layout.width)}
      style={[styles.skeleton, { backgroundColor: shade, borderRadius: radius, height, width }, style]}
    >
      {wide > 0 && (
        <Animated.View
          style={[
            styles.shine,
            {
              transform: [
                { translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-band, wide] }) },
                { skewX: '-20deg' },
              ],
              width: band,
            },
          ]}
        />
      )}
    </View>
  )
}

/** Blocks shown while a page of cards loads. */
export const SkeletonList = ({ heights }: { heights: number[] }) => (
  <View accessibilityLabel="Loading" accessible style={styles.skeletons}>
    {heights.map((height, i) => (
      <Skeleton height={height} key={i} radius={22} />
    ))}
  </View>
)

export const text = StyleSheet.create({
  body: { color: color.textMuted, fontSize: 13.5, lineHeight: 19 },
  strong: { color: color.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  title: { color: color.text, fontSize: 18, fontWeight: '800', lineHeight: 25 },
  small: { color: color.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: color.error, fontSize: 13, lineHeight: 18 },
})

export const box = StyleSheet.create({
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
})

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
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

  skeleton: { overflow: 'hidden' },
  shine: { backgroundColor: '#FFFFFFD9', bottom: 0, position: 'absolute', top: 0 },
  skeletons: { gap: 12, padding: 16 },

  noPhoto: { alignItems: 'center', backgroundColor: '#ECE7FC', justifyContent: 'center' },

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

  stepper: { alignItems: 'center', backgroundColor: color.purple, borderRadius: 11, flexDirection: 'row' },
  step: { alignItems: 'center', height: 36, justifyContent: 'center', width: 34 },
  quantity: { color: color.white, fontSize: 14.5, fontWeight: '700', minWidth: 22, textAlign: 'center' },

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
    backgroundColor: '#ECE7FC',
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

  cartBar: {
    alignItems: 'center',
    backgroundColor: color.purple,
    borderRadius: 18,
    boxShadow: `0px 10px 22px -4px ${color.purple}73`,
    flexDirection: 'row',
    gap: 8,
    left: 16,
    paddingHorizontal: 18,
    paddingVertical: 11,
    position: 'absolute',
    right: 16,
  },
  cartCount: { color: color.white, fontSize: 15, fontWeight: '700' },
  cartName: { color: '#DCCFFF', fontSize: 12 },
  cartAction: { color: color.white, fontSize: 14.5, fontWeight: '700' },

  option: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 46 },
  optionName: { color: color.text, flex: 1, fontSize: 14.5 },
  optionPrice: { color: color.navy, fontSize: 14, fontWeight: '600' },
  box: {
    alignItems: 'center',
    borderColor: '#BDB4E6',
    borderRadius: 7,
    borderWidth: 1.6,
    height: 23,
    justifyContent: 'center',
    width: 23,
  },
  round: { borderRadius: 12 },
  boxOn: { backgroundColor: color.purple, borderColor: color.purple },

  live: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    boxShadow: '0px 6px 18px #503CB433',
    flexDirection: 'row',
    gap: 12,
    left: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    position: 'absolute',
    right: 16,
  },
  track: { color: color.purple, fontSize: 14, fontWeight: '700' },

  top: {
    backgroundColor: color.white,
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    gap: 10,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  place: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  placeName: { color: color.text, flexShrink: 1, fontSize: 16, fontWeight: '800' },
  search: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    paddingLeft: 14,
    paddingRight: 4,
  },
  searchInput: { color: color.text, flex: 1, fontSize: 14.5, height: 48, padding: 0 },
  clear: { backgroundColor: 'transparent' },

  footer: {
    backgroundColor: color.white,
    borderTopColor: color.line,
    borderTopWidth: 1,
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  good: { color: '#0B7A4B', fontWeight: '600' },
  amount: { color: color.navy, fontWeight: '600' },
  struck: { textDecorationLine: 'line-through' },
  old: { opacity: 0.5 },
  total: { borderTopColor: color.line, borderTopWidth: 1, paddingTop: 10 },

  steps: { flexDirection: 'row', gap: 5, marginTop: 4 },
  stepOne: { flex: 1, gap: 6 },
  stepBar: { backgroundColor: color.line, borderRadius: 3, height: 5 },
  stepDone: { backgroundColor: color.purple },
  stepName: { color: color.textMuted, fontSize: 10.5, textAlign: 'center' },
  stepNameDone: { color: color.purple, fontWeight: '700' },

  code: { backgroundColor: color.purple, borderColor: color.purple },
  codeTitle: { color: color.white, fontSize: 15, fontWeight: '700' },
  codeText: { color: '#DCCFFF', fontSize: 12.5 },
  codeNumber: { color: color.yellow, fontSize: 27, fontWeight: '800', letterSpacing: 4 },
})
