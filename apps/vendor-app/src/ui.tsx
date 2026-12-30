import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch,
  Text as NativeText, TextInput, View,
} from 'react-native'
import type { TextInputProps, TextStyle, ViewStyle } from 'react-native'
import { ArrowLeft, ArrowRight, ChevronRight, Search, Star, X } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { colors as plainColors, fs, headerColors, shadow } from './theme'

type Palette = Record<keyof typeof plainColors, string>
/** The bar with the main pages: its background, an icon that is not chosen, a chosen one, and what stands behind that. */
type Bar = { back: string; off: string; on: string; pill: string; style: ViewStyle }
export type Skin = ReturnType<typeof makeSkin>

/** Fills its parent with the charcoal gradient. The layer around it keeps the parent's padding out of its size. */
export function Gradient() {
  const id = `g${useId().replace(/\W/g, '')}`
  return (
    <View style={StyleSheet.absoluteFill}>
      <Svg height="100%" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 40" width="100%">
        <Defs>
          <LinearGradient id={id} x1="0" x2="1" y1="0" y2="1">
            <Stop offset="0" stopColor={headerColors[0]} />
            <Stop offset="1" stopColor={headerColors[1]} />
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#${id})`} height="40" width="100" />
        <Path d="M0,34 C28,6 58,40 100,2 L100,0 L52,0 C40,18 18,24 0,20 Z" fill="rgba(255,255,255,0.045)" />
        <Path d="M0,38 C30,20 62,42 100,14" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="0.6" />
      </Svg>
    </View>
  )
}

/** The time now, read again every `every` milliseconds. For "waiting 2m" and breaks that end by themselves. */
export function useNow(every = 15_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(timer)
  }, [every])
  return now
}

/** A page with its title at the top, on the light background, or on white when `plain`. The content scrolls, and moves up for the keyboard. */
export function Page({
  title,
  onBack,
  lead,
  action,
  header,
  tail,
  backdrop,
  bar,
  tabs,
  float,
  overlay,
  onRefresh,
  flush = false,
  plain = false,
  children,
}: {
  title: string
  onBack?: (() => void) | undefined
  /** Stands before the title, where a page over the tabs has its back button. */
  lead?: ReactNode
  /** Stands at the right end of the title, such as a button with an icon. */
  action?: ReactNode
  /** Replaces the title, for the home page. */
  header?: ReactNode
  /** Drawn behind the top of the page, from edge to edge. */
  backdrop?: ReactNode
  /** Extra content under the title that does not scroll away, such as filter chips. */
  tail?: ReactNode
  /** Stays at the bottom of the screen. */
  bar?: ReactNode
  /** The `Tabs`, which touch the edges of the screen. */
  tabs?: ReactNode
  /** Stays above the content, such as an add button. */
  float?: ReactNode
  /** Covers the whole page, such as a `Sheet`. */
  overlay?: ReactNode
  /** Pulling the content down calls this. */
  onRefresh?: (() => Promise<unknown>) | undefined
  /** Something else, such as the tab bar, already keeps clear of the bottom edge of the phone. */
  flush?: boolean
  /** A white page with its title on it and no colour behind the title. For the sign-up. */
  plain?: boolean
  children: ReactNode
}) {
  const { colors, headerTop, styles } = useSkin()
  const { top, bottom } = useSafeAreaInsets()
  const [refreshing, setRefreshing] = useState(false)
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.page, (plain || (header && !backdrop)) ? styles.pagePlain : null]}>
      <View style={[styles.header, { paddingTop: top + headerTop }]}>
        {backdrop}
        {header ?? (
          <View style={styles.titleRow}>
            {onBack && (
              <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={onBack} style={styles.round}>
                <ArrowLeft color={colors.text} size={20} />
              </Pressable>
            )}
            {lead}
            <NativeText accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</NativeText>
            {action}
          </View>
        )}
        {tail}
      </View>
      <View style={styles.fill}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, { paddingBottom: (bar || tabs || flush ? 0 : bottom) + (float ? 88 : 24) }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                colors={[colors.accent]}
                onRefresh={() => {
                  setRefreshing(true)
                  void onRefresh().finally(() => setRefreshing(false))
                }}
                refreshing={refreshing}
                tintColor={colors.accent}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
        {float}
      </View>
      {bar && <View style={[styles.barWrap, { paddingBottom: Math.max(bottom, 10) }]}>{bar}</View>}
      {tabs}
      <UnderSheet.Provider value={flush ? 0 : bottom}>{overlay}</UnderSheet.Provider>
    </KeyboardAvoidingView>
  )
}

/** A round button with only an icon, for the `lead` and the `action` of a page. */
export function RoundButton({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  const { colors, styles } = useSkin()
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
      <Icon color={colors.text} size={20} />
    </Pressable>
  )
}

/** The bar with the main pages. It touches both sides and the bottom of the screen, and keeps its buttons clear of the phone's own. */
export function Tabs<T extends string>({ tabs, value, onChange, badges }: { tabs: readonly (readonly [T, string, LucideIcon])[]; value: T | undefined; onChange: (tab: T) => void; badges?: Partial<Record<T, number>> }) {
  const { bar, styles } = useSkin()
  const { bottom } = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { paddingBottom: bottom + 7 }]}>
      {tabs.map(([id, label, Icon]) => {
        const on = id === value
        const tint = on ? bar.on : bar.off
        const badge = badges?.[id] ?? 0
        return (
          <Pressable accessibilityLabel={badge > 0 ? `${label}, ${badge} new` : label} accessibilityRole="tab" accessibilityState={{ selected: on }} key={id} onPress={() => onChange(id)} style={[styles.tab, on && styles.tabOn]}>
            <View>
              <Icon color={tint} size={22} strokeWidth={on ? 2.5 : 2} />
              {badge > 0 && (
                <View style={styles.badge}>
                  <NativeText style={styles.badgeText}>{badge > 9 ? '9+' : badge}</NativeText>
                </View>
              )}
            </View>
            <NativeText maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.tabText, { color: tint }]}>{label}</NativeText>
          </Pressable>
        )
      })}
    </View>
  )
}

const sizes = { caption: fs.secondary, body: fs.card, title: fs.title }

export const Text = ({ tone = 'body', size = 'body', children }: { tone?: keyof Skin['tones']; size?: keyof typeof sizes; children: ReactNode }) => {
  const { styles, tones } = useSkin()
  return (
    <NativeText style={[{ color: tones[tone], fontSize: sizes[size] }, size === 'title' && styles.bold]}>{children}</NativeText>
  )
}

/** `busy` shows a spinner and refuses taps, so one tap is one request. */
export function Button({ label, onPress, disabled = false, tone = 'primary', icon: Icon, busy = false }: {
  label: string
  onPress: () => void
  disabled?: boolean
  tone?: keyof Skin['buttonTones']
  icon?: LucideIcon | undefined
  busy?: boolean
}) {
  const { buttonTones, styles } = useSkin()
  const { bg, fg, edge } = buttonTones[tone]
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, borderColor: edge }, (pressed || off) && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : Icon ? <Icon color={fg} size={16} /> : null}
      <NativeText numberOfLines={1} style={[styles.buttonText, { color: fg }]}>{label}</NativeText>
    </Pressable>
  )
}

export function Input({ label, error, ...props }: Omit<TextInputProps, 'style'> & { label: string; error?: string | undefined }) {
  const { colors, styles } = useSkin()
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.textMuted} style={[styles.input, props.multiline && styles.inputTall, error ? styles.inputError : null]} {...props} />
      {error ? <Text size="caption" tone="danger">{error}</Text> : null}
    </View>
  )
}

/** A search field with a clear button. */
export function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  const { colors, styles } = useSkin()
  return (
    <View style={styles.search}>
      <Search color={colors.textMuted} size={18} />
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={colors.textMuted}
        style={styles.searchInput}
        value={value}
      />
      {value !== '' && (
        <Pressable accessibilityLabel="Clear the search" accessibilityRole="button" hitSlop={10} onPress={() => onChange('')}>
          <X color={colors.textMuted} size={16} />
        </Pressable>
      )}
    </View>
  )
}

/** A white card. With `onPress` the whole card is a button. */
export function Box({ children, onPress, alert }: { children: ReactNode; onPress?: () => void; alert?: boolean }) {
  const { styles } = useSkin()
  const style = [styles.box, alert && styles.boxAlert]
  if (!onPress) return <View style={style}>{children}</View>
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...style, pressed && styles.pressed]}>
      {children}
    </Pressable>
  )
}

/** A white card with a title and, when given, a link on the right such as "View all". */
export function Card({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  const { colors, styles } = useSkin()
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <NativeText accessibilityRole="header" style={styles.cardTitle}>{title}</NativeText>
        {action && onAction && (
          <Pressable accessibilityLabel={action} accessibilityRole="button" hitSlop={10} onPress={onAction} style={styles.cardLink}>
            <NativeText style={styles.linkText}>{action}</NativeText>
            <ArrowRight color={colors.accent} size={13} />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  )
}

/** The small heading over a group of cards. */
export const Heading = ({ children }: { children: string }) => {
  const { styles } = useSkin()
  return (
    <NativeText accessibilityRole="header" style={styles.heading}>{children}</NativeText>
  )
}

export const Row = ({ children }: { children: ReactNode }) => <View style={useSkin().styles.row}>{children}</View>
export const Fill = ({ children }: { children: ReactNode }) => <View style={useSkin().styles.fill}>{children}</View>
export const Strong = ({ children }: { children: ReactNode }) => <NativeText style={useSkin().styles.strong}>{children}</NativeText>

export function Link({ label, onPress, danger = false, disabled = false }: { label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const { styles } = useSkin()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [styles.link, (pressed || disabled) && styles.pressed]}
    >
      <NativeText style={[styles.linkText, danger && styles.dangerText]}>{label}</NativeText>
    </Pressable>
  )
}

/** Chips next to each other. More than one can be on when `value` is a list. `inBar` is for the top of a page: one line that scrolls sideways, without the label. */
export function Choices<T extends string>({ label, options, value, onPress, inBar }: { label: string; options: readonly (readonly [T, string])[]; value: T | readonly T[] | undefined; onPress: (id: T) => void; inBar?: boolean }) {
  const { styles } = useSkin()
  const isOn = (id: T) => (Array.isArray(value) ? value.includes(id) : id === value)
  const chips = options.map(([id, name]) => (
      <Pressable
        accessibilityLabel={`${label}: ${name}`}
        accessibilityRole="button"
        accessibilityState={{ selected: isOn(id) }}
        key={id}
        onPress={() => onPress(id)}
        style={[styles.chip, isOn(id) && styles.chipOn]}
      >
        <NativeText style={[styles.chipText, isOn(id) && styles.chipTextOn]}>{name}</NativeText>
      </Pressable>
    ))
  return (
    <View style={styles.field}>
      {!inBar && <NativeText style={styles.label}>{label}</NativeText>}
      {inBar ? (
        <ScrollView contentContainerStyle={styles.chipLine} horizontal showsHorizontalScrollIndicator={false}>
          {chips}
        </ScrollView>
      ) : (
        <View style={styles.choices}>{chips}</View>
      )}
    </View>
  )
}

/** A pill with the choices side by side. The chosen one is solid. A number after the name is shown as a count. */
export function Segment<T extends string>({ options, value, onChange }: { options: readonly (readonly [T, string, number?])[]; value: T; onChange: (id: T) => void }) {
  const { styles } = useSkin()
  return (
    <View accessibilityRole="tablist" style={styles.segment}>
      {options.map(([id, label, count]) => {
        const on = id === value
        return (
          <Pressable
            accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            key={id}
            onPress={() => onChange(id)}
            style={[styles.segmentButton, on && styles.segmentOn]}
          >
            <NativeText numberOfLines={1} style={[styles.segmentText, on && styles.segmentTextOn]}>{label}</NativeText>
            {count !== undefined && count > 0 && (
              <View style={[styles.count, on && styles.countOn]}>
                <NativeText style={[styles.countText, on && styles.countTextOn]}>{count > 99 ? '99+' : count}</NativeText>
              </View>
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

export const Toggle = ({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) => {
  const { colors } = useSkin()
  return (
    <Switch
      accessibilityLabel={label}
      disabled={disabled}
      onValueChange={onChange}
      thumbColor={colors.white}
      trackColor={{ false: '#D4D4D4', true: colors.accent }}
      value={value}
    />
  )
}

/** A small label, such as "Waiting for approval". */
export const Tag = ({ label, tone = 'neutral' }: { label: string; tone?: keyof Skin['tagTones'] }) => {
  const { styles, tagTones } = useSkin()
  return (
    <View style={[styles.tag, { backgroundColor: tagTones[tone][0] }]}>
      <NativeText style={[styles.tagText, { color: tagTones[tone][1] }]}>{label}</NativeText>
    </View>
  )
}

/** A photo, or an icon on a soft square when there is none. `image` is a full address. */
export function Thumb({ image, size, icon: Icon, radius = 14 }: { image: string; size: number; icon: LucideIcon; radius?: number }) {
  const { colors, styles } = useSkin()
  const box = { borderRadius: radius, height: size, width: size }
  /** A photo that could not be loaded gives way to the icon. */
  const [broken, setBroken] = useState('')
  return image && image !== broken ? (
    <Image accessibilityIgnoresInvertColors onError={() => setBroken(image)} source={{ uri: image }} style={[box, styles.noPhoto]} />
  ) : (
    <View style={[box, styles.noPhoto]}>
      <Icon color={colors.accent} size={Math.round(size * 0.38)} />
    </View>
  )
}

const dietTints: Record<string, string> = { egg: plainColors.amber, non_veg: plainColors.danger, veg: plainColors.success }
const dietNames: Record<string, string> = { egg: 'Contains egg', non_veg: 'Non-vegetarian', veg: 'Vegetarian' }

/** The square with a dot that marks a dish as veg, egg or non-veg. */
export function VegMark({ type }: { type: string }) {
  const { colors, styles } = useSkin()
  const tint = dietTints[type] ?? colors.textMuted
  return (
    <View accessibilityLabel={dietNames[type] ?? type} accessible style={[styles.veg, { borderColor: tint }]}>
      <View style={[styles.vegDot, { backgroundColor: tint }]} />
    </View>
  )
}

/** Five stars, `value` of them filled. */
export const Stars = ({ value, size = 14 }: { value: number; size?: number }) => {
  const { colors, styles } = useSkin()
  return (
    <View accessibilityLabel={`${value} of 5 stars`} accessible style={styles.stars}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star color={colors.amber} fill={n <= Math.round(value) ? colors.amber : 'transparent'} key={n} size={size} />
      ))}
    </View>
  )
}

/** A line of a settings list: icon, title, a line under it, and an arrow. `soon` marks a page that is not built. */
export function MenuRow({ icon: Icon, title, sub, onPress, soon = false, danger = false }: {
  icon: LucideIcon
  title: string
  sub?: string | undefined
  onPress?: (() => void) | undefined
  soon?: boolean
  danger?: boolean
}) {
  const { colors, styles } = useSkin()
  const tint = danger ? colors.danger : soon ? colors.textMuted : colors.accent
  return (
    <Pressable
      accessibilityLabel={soon ? `${title}, coming soon` : title}
      accessibilityRole="button"
      accessibilityState={{ disabled: soon || !onPress }}
      disabled={soon || !onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
    >
      <View style={styles.menuIcon}>
        <Icon color={tint} size={18} />
      </View>
      <View style={styles.fill}>
        <NativeText style={[styles.menuTitle, danger && styles.dangerText, soon && styles.mutedText]}>{title}</NativeText>
        {sub ? <NativeText style={styles.menuSub}>{sub}</NativeText> : null}
      </View>
      {soon ? <Tag label="Coming soon" /> : onPress ? <ChevronRight color={colors.textMuted} size={18} /> : null}
    </Pressable>
  )
}

/** False around a page that is kept but hidden, such as a tab that is not open. */
export const Shown = createContext(true)
/** The height of the phone's own buttons that a `Sheet` keeps clear of. 0 on a page over the tab bar, which does it already. */
const UnderSheet = createContext<number | undefined>(undefined)

/**
 * A panel that slides over the bottom of a page. Give it to the page's `overlay`, so it covers the page and not only a card.
 * The phone's back button closes it.
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { colors, styles } = useSkin()
  const isShown = useContext(Shown)
  const insets = useSafeAreaInsets()
  const under = useContext(UnderSheet) ?? insets.bottom
  useEffect(() => {
    if (!isShown) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose()
      return true
    })
    return () => button.remove()
  }, [onClose, isShown])
  return (
    <View style={styles.sheetWrap}>
      <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.scrim} />
      <View accessibilityViewIsModal style={styles.sheet}>
        <View style={styles.row}>
          <NativeText accessibilityRole="header" numberOfLines={2} style={styles.sheetTitle}>{title}</NativeText>
          <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={8} onPress={onClose} style={styles.sheetClose}>
            <X color={colors.textSecondary} size={18} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={[styles.sheetBody, { paddingBottom: under + 20 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    </View>
  )
}

type Say = (text: string, tone?: 'danger' | 'success') => void
const SayContext = createContext<Say>(() => {})
/** Shows a short message over whatever is open, for example when the server refuses a change. */
export const useSay = () => useContext(SayContext)

/** Put this around the screens that use `useSay`. The message goes away by itself, or on a tap. */
export function Toasts({ children }: { children: ReactNode }) {
  const { styles } = useSkin()
  const [toast, setToast] = useState<{ text: string; tone: 'danger' | 'success' }>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const say = useCallback<Say>((text, tone = 'danger') => {
    clearTimeout(timer.current)
    setToast({ text, tone })
    timer.current = setTimeout(() => setToast(undefined), 5000)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <SayContext.Provider value={say}>
      <View style={styles.fill}>
        {children}
        {toast && (
          <Pressable
            accessibilityLabel={`${toast.text} Close`}
            accessibilityLiveRegion="assertive"
            accessibilityRole="alert"
            onPress={() => setToast(undefined)}
            style={[styles.toast, toast.tone === 'success' && styles.toastGood]}
          >
            <NativeText style={styles.toastText}>{toast.text}</NativeText>
          </Pressable>
        )}
      </View>
    </SayContext.Provider>
  )
}

export const Loading = () => {
  const { colors, styles } = useSkin()
  return (
    <View accessibilityLabel="Loading" accessible style={styles.notice}>
      <ActivityIndicator color={colors.accent} size="large" />
    </View>
  )
}

export const Failed = ({ error, onRetry }: { error: string; onRetry: () => void }) => {
  const { styles } = useSkin()
  return (
    <View style={styles.notice}>
      <Text tone="danger">{error}</Text>
      <Button label="Try again" onPress={onRetry} />
    </View>
  )
}

export function Empty({ children, icon: Icon }: { children: string; icon?: LucideIcon }) {
  const { colors, styles } = useSkin()
  return (
    <View style={styles.notice}>
      {Icon && (
        <View style={styles.emptyArt}>
          <Icon color={colors.accent} size={34} />
        </View>
      )}
      <NativeText style={styles.emptyText}>{children}</NativeText>
    </View>
  )
}

const makeStyles = (colors: Palette, bar: Bar, heading: TextStyle, title: TextStyle) => StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontWeight: '700' },
  page: { backgroundColor: colors.bg, flex: 1 },
  pagePlain: { backgroundColor: colors.surface },
  header: { gap: 10, paddingHorizontal: 16 },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  title: { color: colors.text, flex: 1, fontSize: fs.title, fontWeight: '700', ...heading, ...title },
  round: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 21,
    borderWidth: 1,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  content: { gap: 12, padding: 16 },
  barWrap: { paddingHorizontal: 16, paddingTop: 8 },
  tabs: { ...bar.style, backgroundColor: bar.back, flexDirection: 'row', paddingHorizontal: 6, paddingTop: 7 },
  tab: { alignItems: 'center', borderRadius: 20, flex: 1, gap: 3, height: 54, justifyContent: 'center' },
  tabOn: { backgroundColor: bar.pill },
  tabText: { fontSize: fs.meta, fontWeight: '600' },
  badge: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 9,
    height: 17,
    justifyContent: 'center',
    minWidth: 17,
    position: 'absolute',
    right: -10,
    top: -6,
  },
  badgeText: { color: colors.white, fontSize: fs.meta, fontWeight: '700' },
  button: { alignItems: 'center', borderRadius: 22, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 44, paddingHorizontal: 20 },
  buttonText: { fontSize: fs.body, fontWeight: '600' },
  field: { gap: 4 },
  label: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: fs.card,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  inputTall: { minHeight: 88, paddingTop: 12, textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger },
  search: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 46,
    paddingHorizontal: 14,
  },
  searchInput: { color: colors.text, flex: 1, fontSize: fs.card, padding: 0 },
  box: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, gap: 8, padding: 14, ...shadow },
  boxAlert: { borderColor: '#F3B1B1' },
  cardTitle: { color: colors.text, flex: 1, fontSize: fs.card, fontWeight: '700', ...heading },
  cardLink: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  heading: { color: colors.deep, fontSize: fs.card, fontWeight: '700', marginTop: 4, ...heading },
  pressed: { opacity: 0.55 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  strong: { color: colors.text, fontSize: fs.card, fontWeight: '600' },
  link: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 32 },
  linkText: { color: colors.accent, fontSize: fs.body, fontWeight: '600' },
  dangerText: { color: colors.danger },
  mutedText: { color: colors.textSecondary },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipLine: { gap: 8 },
  chip: { backgroundColor: colors.surface, borderColor: colors.line, borderRadius: 18, borderWidth: 1, height: 36, justifyContent: 'center', paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.deep, borderColor: colors.deep },
  chipText: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  chipTextOn: { color: colors.white },
  segment: { backgroundColor: colors.surfaceLight, borderRadius: 22, flexDirection: 'row', padding: 4 },
  segmentButton: { alignItems: 'center', borderRadius: 18, flex: 1, flexDirection: 'row', gap: 6, height: 36, justifyContent: 'center', paddingHorizontal: 4 },
  segmentOn: { backgroundColor: colors.deep },
  segmentText: { color: colors.textSecondary, flexShrink: 1, fontSize: fs.secondary, fontWeight: '600' },
  segmentTextOn: { color: colors.white },
  count: { alignItems: 'center', backgroundColor: colors.border, borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 4 },
  countOn: { backgroundColor: 'rgba(255,255,255,0.22)' },
  countText: { color: colors.textSecondary, fontSize: fs.meta, fontWeight: '700' },
  countTextOn: { color: colors.white },
  tag: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: fs.meta, fontWeight: '700' },
  noPhoto: { alignItems: 'center', backgroundColor: colors.soft, justifyContent: 'center' },
  veg: { alignItems: 'center', borderRadius: 3, borderWidth: 1.5, height: 14, justifyContent: 'center', width: 14 },
  vegDot: { borderRadius: 3, height: 6, width: 6 },
  stars: { flexDirection: 'row', gap: 2 },
  menuRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48, paddingVertical: 6 },
  menuIcon: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 12, height: 36, justifyContent: 'center', width: 36 },
  menuTitle: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  menuSub: { color: colors.textSecondary, fontSize: fs.label, marginTop: 2 },
  sheetWrap: { inset: 0, justifyContent: 'flex-end', position: 'absolute', zIndex: 20 },
  scrim: { backgroundColor: 'rgba(11, 11, 36, 0.5)', inset: 0, position: 'absolute' },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 8, maxHeight: '88%', paddingHorizontal: 16, paddingTop: 16 },
  sheetTitle: { color: colors.text, flex: 1, fontSize: fs.section, fontWeight: '700', ...heading },
  sheetClose: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  sheetBody: { gap: 12, paddingTop: 4 },
  toast: { backgroundColor: colors.danger, borderRadius: 16, bottom: 96, left: 16, padding: 14, position: 'absolute', right: 16, zIndex: 40, ...shadow },
  toastGood: { backgroundColor: colors.deep },
  toastText: { color: colors.white, fontSize: fs.body, fontWeight: '600' },
  notice: { alignItems: 'stretch', gap: 12, paddingHorizontal: 24, paddingVertical: 36 },
  emptyArt: { alignItems: 'center', alignSelf: 'center', backgroundColor: colors.soft, borderRadius: 42, height: 84, justifyContent: 'center', width: 84 },
  emptyText: { color: colors.textSecondary, fontSize: fs.body, textAlign: 'center' },
})

/** Everything that is drawn from the colours of one skin. */
export function makeSkin({ colors: own, bar: ownBar, heading = {}, title = {}, headerTop = 8 }: {
  colors?: Partial<Palette>
  bar?: Partial<Bar>
  /** The letters of every title. */
  heading?: TextStyle
  /** Only the title at the top of a page. */
  title?: TextStyle
  /** The space over the title of a page, below the clock of the phone. */
  headerTop?: number
} = {}) {
  const colors: Palette = { ...plainColors, ...own }
  const bar: Bar = { back: headerColors[0], off: 'rgba(255,255,255,0.65)', on: colors.white, pill: colors.accent, style: {}, ...ownBar }
  return {
    bar,
    colors,
    headerTop,
    styles: makeStyles(colors, bar, heading, title),
    tones: { body: colors.text, danger: colors.danger, muted: colors.textSecondary, success: colors.success },
    buttonTones: {
      primary: { bg: colors.primary, fg: colors.white, edge: colors.primary },
      soft: { bg: colors.soft, fg: colors.accent, edge: colors.line },
      danger: { bg: colors.dangerSoft, fg: colors.danger, edge: '#F5B5B5' },
    },
    tagTones: {
      neutral: [colors.surfaceLight, colors.textSecondary],
      success: [colors.soft, colors.accent],
      warning: [colors.warningSoft, colors.warning],
      danger: [colors.dangerSoft, colors.danger],
      info: [colors.infoSoft, colors.info],
    },
  } as const
}
const plainSkin = makeSkin()
const SkinContext = createContext<Skin>(plainSkin)
/** Gives the parts of this file other colours and title letters inside one module. Without it they look as in `theme.ts`. */
export const SkinProvider = SkinContext.Provider
const useSkin = () => useContext(SkinContext)
