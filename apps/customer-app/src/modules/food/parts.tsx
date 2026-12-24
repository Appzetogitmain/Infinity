/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Animated,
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
import type { ImageStyle, StyleProp, TextInputProps, TextStyle, ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon, Label, color } from '../../ui'
import { countOf, rupees, totalOf } from './model'
import { useFood } from './store'

export const icons = {
  bag: require('./images/bag.png'),
  bike: require('./images/bike.png'),
  chevron: require('../../images/chevron.png'),
  check: require('../../images/check.png'),
  clock: require('./images/clock.png'),
  close: require('./images/close.png'),
  coupon: require('./images/coupon.png'),
  house: require('./images/house.png'),
  locate: require('./images/locate.png'),
  minus: require('./images/minus.png'),
  phone: require('./images/phone.png'),
  pin: require('../../images/pin.png'),
  plus: require('./images/plus.png'),
  receipt: require('./images/receipt.png'),
  search: require('../../images/search.png'),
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

/** A photo, or a drawn plate when there is none or it does not load. */
export function Photo({ uri, style }: { uri: string; style: StyleProp<ImageStyle & ViewStyle> }) {
  const [failed, setFailed] = useState('')
  if (uri && failed !== uri) {
    return <Image onError={() => setFailed(uri)} source={{ uri }} style={style as StyleProp<ImageStyle>} />
  }
  return (
    <View style={[style as StyleProp<ViewStyle>, styles.noPhoto]}>
      <Icon size={26} source={icons.utensils} tint="#A99BE0" />
    </View>
  )
}

const foodColor: Record<string, [string, string]> = {
  veg: [color.success, 'Vegetarian'],
  egg: ['#D08700', 'Contains egg'],
  non_veg: [color.error, 'Non-vegetarian'],
}
/** The square mark on Indian food packs. */
export function FoodMark({ type }: { type: string }) {
  const [tint, name] = foodColor[type] ?? [color.error, 'Non-vegetarian']
  return (
    <View accessibilityLabel={name} accessible style={[styles.mark, { borderColor: tint }]}>
      <View style={[styles.markDot, { backgroundColor: tint }]} />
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
export function CartBar() {
  const { cart, open } = useFood()
  const { bottom } = useSafeAreaInsets()
  if (!cart) return null
  const count = countOf(cart.lines)
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open({ name: 'cart' })}
      style={({ pressed }) => [styles.cartBar, { bottom: bottom + 12 }, pressed && styles.pressed]}
    >
      <View style={styles.fill}>
        <Label style={styles.cartCount}>
          {count} {count === 1 ? 'item' : 'items'} · {rupees(totalOf(cart.lines))}
        </Label>
        <Label style={styles.cartName}>{cart.restaurantName}</Label>
      </View>
      <Label style={styles.cartAction}>View cart</Label>
      <Icon size={18} source={icons.bag} tint={color.white} />
    </Pressable>
  )
}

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

  noPhoto: { alignItems: 'center', backgroundColor: '#ECE7FC', justifyContent: 'center' },
  mark: { alignItems: 'center', borderRadius: 3, borderWidth: 1.5, height: 15, justifyContent: 'center', width: 15 },
  markDot: { borderRadius: 4, height: 7, width: 7 },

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
})
