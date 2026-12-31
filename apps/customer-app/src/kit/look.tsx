/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useContext, useEffect, useRef, useState } from 'react'
import type { ComponentRef, ReactNode } from 'react'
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
  Text as NativeText,
  TextInput,
  View,
  useAnimatedValue,
} from 'react-native'
import type { GestureResponderEvent, ImageStyle, StyleProp, TextInputProps, TextProps, TextStyle, ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { photoUrl } from '../api'
import { Appear, Icon, Label, Letters } from '../ui'
import { Press, Skeleton, icons } from './parts'
import { messageOf } from './useLoad'

/** One picture of the strip on a module's first page. */
export type Banner = {
  id: string
  /** A picture in the app, or the photo value of one on the server. */
  image: number | string
  badge?: string
  /** The words on the picture. Left out when the picture has words of its own: then `label` says them to a screen reader. */
  title?: string
  label?: string
  subtitle?: string
  /** The words on the button. Shown only when a tap does something. */
  cta?: string
  /** Where the words stand: "top", "center" or "bottom", then "left", "center" or "right". */
  position?: `${'top' | 'center' | 'bottom'}-${'left' | 'center' | 'right'}`
  /** The colour of the badge and the button. Without it: the colour of the module. */
  accent?: string
  /** Darkens the picture so the words can be read. Pictures made for the strip already have it. */
  needsShade?: boolean
  onPress?: () => void
}

/** One button of the bar at the bottom of a module. */
export type Tab = { key: string; label: string; icon: number }
/** The room the bar takes above the bottom edge. Pages that show it keep this much free. */
export const TAB_SPACE = 76
const TAB_PAD = 6

const SLIDE_MS = 4500
const RESUME_MS = 7000
const BANNER_GAP = 12

/** Text as it is given, in the letters of the module. `Text` in ui.tsx also translates it. */
const Text = ({ style, ...props }: TextProps) => <NativeText {...props} style={[useContext(Letters), style]} />

/** The colours of one module that has a look of its own. */
export type Palette = {
  /** Letters of its own for the titles of pages, sheets and notices. Without it: those of the app. */
  heading?: Pick<TextStyle, 'fontFamily' | 'fontWeight'>
  /** The space over the title of a page, below the clock of the phone. Without it: 8. */
  headerTop?: number
  /** The colour of the module: buttons, links and what is switched on. */
  accent: string
  /** A darker one that can be read as text on the page. */
  dark: string
  /** Behind something soft in the module's colour. */
  tint: string
  /** Around the step an order has reached. */
  ring: string
  page: string
  white: string
  text: string
  sub: string
  muted: string
  line: string
  lineLight: string
  chip: string
  danger: string
  dangerTint: string
  success: string
  /** The words and the background of a finished order's status. */
  done: [ink: string, shade: string]
  /** The same for a cancelled one. Left out: the red of an error. */
  off?: [ink: string, shade: string]
  /** Shown where a photo is missing, and in an empty list. */
  emptyIcon: number
}

/**
 * The buttons, chips, headers and cards of a module, drawn in its own colours. Call it once in the module's `parts.tsx`.
 * The purple pieces of the app are in `parts.tsx` here; these are for modules that do not use the purple.
 */
export function makeLook(p: Palette) {
  const text = StyleSheet.create({
    body: { color: p.sub, fontSize: 13, lineHeight: 18 },
    strong: { color: p.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
    small: { color: p.sub, fontSize: 12, lineHeight: 16 },
    error: { color: p.danger, fontSize: 13, lineHeight: 18 },
  })

  const box = StyleSheet.create({
    page: { backgroundColor: p.page, flex: 1 },
    card: {
      backgroundColor: p.white,
      borderColor: p.lineLight,
      borderRadius: 22,
      borderWidth: 1,
      boxShadow: '0px 4px 10px #0000000F',
      gap: 10,
      padding: 14,
    },
    row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    between: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
    fill: { flex: 1 },
    bleed: { flexGrow: 0, marginHorizontal: -16 },
    rail: { flexDirection: 'row', gap: 10, paddingBottom: 6, paddingHorizontal: 16 },
    chips: { gap: 8, paddingBottom: 8, paddingHorizontal: 16 },
    content: { gap: 14, padding: 16 },
  })

  const styles = StyleSheet.create({
    fill: { flex: 1 },
    off: { opacity: 0.5 },
    noPhoto: { alignItems: 'center', backgroundColor: p.lineLight, justifyContent: 'center' },

    header: { alignItems: 'center', backgroundColor: p.page, flexDirection: 'row', gap: 10, paddingBottom: 10, paddingHorizontal: 16 },
    round: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderRadius: 22,
      boxShadow: '0px 4px 10px #0000000F',
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
    headerTitle: { color: p.text, flex: 1, fontSize: 20, fontWeight: '700', ...p.heading },

    btn: {
      alignItems: 'center',
      backgroundColor: p.accent,
      borderRadius: 26,
      boxShadow: `0px 6px 12px ${p.accent}4D`,
      flexDirection: 'row',
      gap: 8,
      height: 52,
      justifyContent: 'center',
      paddingHorizontal: 20,
    },
    btnPlain: { backgroundColor: p.white, borderColor: p.line, borderWidth: 1, boxShadow: 'none' },
    btnDanger: { backgroundColor: p.dangerTint, boxShadow: 'none' },
    btnText: { fontSize: 16, fontWeight: '600' },
    link: { color: p.dark, fontSize: 13, fontWeight: '700' },

    stepper: { alignItems: 'center', backgroundColor: p.accent, flexDirection: 'row' },
    step: { alignItems: 'center', justifyContent: 'center' },
    quantity: { color: p.white, fontSize: 13, fontWeight: '700', minWidth: 20, textAlign: 'center' },

    chip: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderColor: p.line,
      borderRadius: 18,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      height: 36,
      paddingHorizontal: 12,
    },
    chipOn: { backgroundColor: p.accent, borderColor: p.accent },
    chipText: { color: p.text, fontSize: 13, fontWeight: '600' },
    chipTextOn: { color: p.white },

    search: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderColor: p.line,
      borderRadius: 16,
      borderWidth: 1,
      boxShadow: '0px 4px 12px #11182714',
      flexDirection: 'row',
      gap: 10,
      height: 50,
      paddingHorizontal: 14,
    },
    searchInput: { color: p.text, flex: 1, fontSize: 14, fontWeight: '500', height: 50, padding: 0 },
    searchSmall: { borderRadius: 12, gap: 8, height: 38, paddingHorizontal: 11 },
    searchInputSmall: { height: 36 },
    hint: { bottom: 0, justifyContent: 'center', left: 44, overflow: 'hidden', position: 'absolute', right: 44, top: 0 },

    notice: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 32 },
    noticeIcon: { alignItems: 'center', backgroundColor: p.tint, borderRadius: 32, height: 64, justifyContent: 'center', width: 64 },
    noticeTitle: { color: p.text, fontSize: 18, fontWeight: '600', lineHeight: 24, marginTop: 16, textAlign: 'center', ...p.heading },
    noticeBody: { fontSize: 14, lineHeight: 20, marginTop: 8, textAlign: 'center' },
    noticeButton: {
      alignItems: 'center',
      borderColor: p.accent,
      borderRadius: 22,
      borderWidth: 1.5,
      justifyContent: 'center',
      marginTop: 20,
      minHeight: 44,
      paddingHorizontal: 24,
    },
    noticeButtonText: { color: p.accent, fontSize: 14, fontWeight: '600' },

    sectionHead: { alignItems: 'center', flexDirection: 'row', marginBottom: 12, marginTop: 8 },
    sectionIcon: { alignItems: 'center', backgroundColor: p.tint, borderRadius: 8, height: 28, justifyContent: 'center', marginRight: 8, width: 28 },
    sectionTitle: { color: p.text, flexShrink: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.3, lineHeight: 24, ...p.heading },
    sectionEnd: { alignItems: 'center', flexDirection: 'row', gap: 3, marginLeft: 'auto', paddingLeft: 8 },

    tile: { alignItems: 'center', justifyContent: 'center' },
    statusPill: { alignItems: 'center', borderRadius: 999, flexDirection: 'row', gap: 6, paddingHorizontal: 9, paddingVertical: 5 },
    statusDot: { borderRadius: 3, height: 6, width: 6 },
    statusText: { fontSize: 11, fontWeight: '700' },

    stage: { flexDirection: 'row', gap: 10 },
    stageRail: { alignItems: 'center', width: 28 },
    stageDot: { alignItems: 'center', backgroundColor: p.line, borderRadius: 11, height: 22, justifyContent: 'center', width: 22 },
    stageDone: { backgroundColor: p.success },
    stageNow: { backgroundColor: p.accent, boxShadow: `0px 0px 0px 4px ${p.ring}` },
    stageLine: { backgroundColor: p.line, height: 22, width: 2 },
    stageName: { color: p.muted, flex: 1, fontSize: 14, marginTop: 2 },
    stageNameDone: { color: p.text, fontWeight: '600' },
    stageNameNow: { color: p.dark, fontWeight: '700' },

    live: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderColor: p.line,
      borderRadius: 18,
      borderWidth: 1,
      boxShadow: '0px 6px 18px #00000026',
      flexDirection: 'row',
      gap: 12,
      left: 16,
      paddingHorizontal: 14,
      paddingVertical: 10,
      position: 'absolute',
      right: 16,
    },

    cartHost: { left: 12, position: 'absolute', right: 12 },
    cartBar: {
      alignItems: 'center',
      backgroundColor: p.accent,
      borderColor: '#FFFFFF29',
      borderRadius: 999,
      borderWidth: 1,
      boxShadow: '0px 8px 12px #0000004D',
      flexDirection: 'row',
      gap: 12,
      minHeight: 60,
      overflow: 'hidden',
      paddingLeft: 10,
      paddingRight: 8,
      paddingVertical: 8,
    },
    cartSheen: { backgroundColor: '#FFFFFF14', height: '50%', left: 0, position: 'absolute', right: 0, top: 0 },
    cartThumbs: { alignItems: 'center', flexDirection: 'row' },
    cartThumb: {
      alignItems: 'center',
      backgroundColor: '#FFFFFF29',
      borderColor: '#FFFFFFEB',
      borderRadius: 21,
      borderWidth: 2,
      height: 42,
      justifyContent: 'center',
      overflow: 'hidden',
      width: 42,
    },
    cartBehind: { marginLeft: -16 },
    cartPhoto: { height: 42, width: 42 },
    cartBadge: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderRadius: 9,
      height: 18,
      justifyContent: 'center',
      minWidth: 18,
      paddingHorizontal: 4,
      position: 'absolute',
      right: -8,
      top: -6,
    },
    cartBadgeText: { color: p.dark, fontSize: 10, fontWeight: '800' },
    cartTitle: { color: p.white, fontSize: 15, fontWeight: '700', lineHeight: 20 },
    cartSub: { color: '#FFFFFFE6', fontSize: 12, fontWeight: '600', lineHeight: 16 },
    cartGo: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderRadius: 999,
      flexDirection: 'row',
      gap: 2,
      minHeight: 44,
      paddingLeft: 16,
      paddingRight: 10,
    },
    cartGoText: { color: p.dark, fontSize: 14, fontWeight: '800' },

    sheetPage: { backgroundColor: '#11182780', flex: 1 },
    sheetSpace: { flex: 1, minHeight: 80 },
    sheet: {
      backgroundColor: p.white,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      flexShrink: 1,
      gap: 12,
      paddingHorizontal: 18,
      paddingTop: 10,
    },
    handle: { alignSelf: 'center', backgroundColor: p.line, borderRadius: 2, height: 4, width: 40 },
    sheetTop: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    sheetTitle: { color: p.text, flex: 1, fontSize: 18, fontWeight: '700', ...p.heading },
    sheetClose: { alignItems: 'center', backgroundColor: p.chip, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
    sheetContent: { gap: 12, paddingBottom: 6 },

    tabBar: {
      alignItems: 'center',
      backgroundColor: p.white,
      borderColor: p.line,
      borderRadius: 26,
      borderWidth: 1,
      boxShadow: '0px 6px 16px #00000024',
      flexDirection: 'row',
      height: 62,
      left: 16,
      paddingHorizontal: TAB_PAD,
      position: 'absolute',
      right: 16,
    },
    tabBarFull: { borderRadius: 0, borderWidth: 0, borderTopWidth: 1, bottom: 0, boxShadow: '0px -4px 12px #0000000F', left: 0, right: 0 },
    tabPill: { backgroundColor: p.tint, borderRadius: 20, height: 46, left: 0, position: 'absolute', top: 7 },
    tab: { alignItems: 'center', flexBasis: 0, flexGrow: 1, gap: 2, height: 60, justifyContent: 'center' },
    tabLabel: { color: p.sub, fontSize: 11, fontWeight: '600', lineHeight: 14 },
    tabLabelOn: { color: p.dark, fontWeight: '800' },

    banners: { marginBottom: 8, marginTop: 4 },
    banner: { backgroundColor: p.lineLight, overflow: 'hidden' },
    bannerNext: { marginLeft: BANNER_GAP },
    /** Dark only behind the words, so the picture on the right keeps its colours. */
    bannerShade: { [Platform.OS === 'web' ? 'backgroundImage' : 'experimental_backgroundImage']: 'linear-gradient(90deg, #00000080 0%, #00000059 45%, #00000000 75%)', inset: 0, position: 'absolute' },
    bannerWords: { inset: 0, padding: 14, position: 'absolute' },
    bannerBlock: { gap: 5 },
    bannerBadge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
    bannerBadgeText: { color: p.white, fontSize: 10, fontWeight: '600', letterSpacing: 0.8 },
    bannerTitle: { color: p.white, fontSize: 18, fontWeight: '600', letterSpacing: -0.2, lineHeight: 22, textShadowColor: '#00000066', textShadowOffset: { height: 1, width: 0 }, textShadowRadius: 6 },
    bannerSub: { color: '#FFFFFFEB', fontSize: 11.5, fontWeight: '500', lineHeight: 15, textShadowColor: '#00000066', textShadowOffset: { height: 1, width: 0 }, textShadowRadius: 6 },
    bannerButton: { alignItems: 'center', borderRadius: 15, flexDirection: 'row', gap: 5, height: 30, marginTop: 2, paddingHorizontal: 12 },
    bannerButtonText: { color: p.white, fontSize: 12, fontWeight: '600' },
    bannerDots: { alignItems: 'center', flexDirection: 'row', gap: 5, justifyContent: 'center', marginTop: 8 },
    bannerDot: { backgroundColor: p.muted, borderRadius: 3, height: 6, opacity: 0.5, width: 6 },
    bannerDotOn: { backgroundColor: p.accent, opacity: 1, width: 18 },

    fieldLabel: { color: p.sub, fontSize: 12.5, fontWeight: '600', marginBottom: 5 },
    field: {
      backgroundColor: p.white,
      borderColor: p.line,
      borderRadius: 14,
      borderWidth: 1,
      color: p.text,
      fontSize: 15,
      minHeight: 48,
      paddingHorizontal: 14,
    },
    fieldWrong: { borderColor: p.danger },
    option: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 },
    optionName: { color: p.text, flex: 1, fontSize: 14 },
    optionPrice: { color: p.sub, fontSize: 14, fontWeight: '500' },
    mark: { alignItems: 'center', borderColor: p.muted, borderRadius: 6, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 },
    markRound: { borderRadius: 11 },
    markOn: { borderColor: p.accent },
    markFilled: { backgroundColor: p.accent },
    dot: { backgroundColor: p.accent, borderRadius: 5, height: 10, width: 10 },
    footer: { backgroundColor: p.white, borderTopColor: p.line, borderTopWidth: 1, gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  })

  /** Text of any length. `Label` is for one line that shrinks to fit. */
  const Words = ({ style, children }: { style?: StyleProp<TextStyle>; children: ReactNode }) => (
    <Text maxFontSizeMultiplier={1.2} style={[text.body, style]}>
      {children}
    </Text>
  )

  /** A grey block in the shape of what is loading. */
  const Bone = (props: Omit<Parameters<typeof Skeleton>[0], 'shade'>) => <Skeleton shade={p.line} {...props} />

  /** A photo, or a grey box with a drawing when there is none or it does not load. */
  function Photo({ uri, style, icon = p.emptyIcon }: { uri: string; style: StyleProp<ImageStyle & ViewStyle>; icon?: number }) {
    const [failed, setFailed] = useState('')
    if (uri && failed !== uri) {
      return <Image onError={() => setFailed(uri)} source={{ uri: photoUrl(uri) }} style={style as StyleProp<ImageStyle>} />
    }
    return (
      <View style={[style as StyleProp<ViewStyle>, styles.noPhoto]}>
        <Icon size={24} source={icon} tint={p.muted} />
      </View>
    )
  }

  /** An arrow made from the down arrow of the kit. */
  function Arrow({ to, size = 18, tint = p.sub }: { to: 'left' | 'right' | 'up' | 'down'; size?: number; tint?: string }) {
    const rotate = { down: '0deg', left: '90deg', right: '-90deg', up: '180deg' }[to]
    return (
      <View style={{ transform: [{ rotate }] }}>
        <Icon size={size} source={icons.chevron} tint={tint} />
      </View>
    )
  }

  /** A round white button with one icon. */
  function IconButton({ icon, label, onPress, tint = p.text }: { icon: number; label: string; onPress: () => void; tint?: string }) {
    return (
      <Press accessibilityLabel={label} hitSlop={6} onPress={onPress} style={styles.round}>
        <Icon size={20} source={icon} tint={tint} />
      </Press>
    )
  }

  /** The top of a page that is not the first one: back, a title and something at the end. */
  function Header({ title, icon, onBack, right }: { title: string; icon?: number; onBack: () => void; right?: ReactNode }) {
    const { top } = useSafeAreaInsets()
    return (
      <View style={[styles.header, { paddingTop: top + (p.headerTop ?? 8) }]}>
        <Press accessibilityLabel="Back" hitSlop={6} onPress={onBack} style={styles.round}>
          <Arrow tint={p.text} to="left" />
        </Press>
        {icon !== undefined && <Icon size={20} source={icon} tint={p.dark} />}
        <Label accessibilityRole="header" style={styles.headerTitle}>
          {title}
        </Label>
        {right}
      </View>
    )
  }

  /** The main button of the module. */
  function Btn({
    label,
    onPress,
    icon,
    busy = false,
    disabled = false,
    tone = 'accent',
  }: {
    label: string
    onPress: () => void
    icon?: number
    busy?: boolean
    disabled?: boolean
    tone?: 'accent' | 'plain' | 'danger'
  }) {
    const ink = tone === 'accent' ? p.white : tone === 'danger' ? p.danger : p.text
    return (
      <Press
        accessibilityState={{ busy, disabled }}
        disabled={disabled || busy}
        onPress={onPress}
        style={[styles.btn, tone === 'plain' && styles.btnPlain, tone === 'danger' && styles.btnDanger, disabled && styles.off]}
      >
        {busy ? (
          <ActivityIndicator color={ink} />
        ) : (
          <>
            <Label style={[styles.btnText, { color: ink }]}>{label}</Label>
            {icon !== undefined && <Icon size={18} source={icon} tint={ink} />}
          </>
        )}
      </Press>
    )
  }

  function TextLink({ label, onPress, tint = p.dark }: { label: string; onPress: () => void; tint?: string }) {
    return (
      <Press hitSlop={12} onPress={onPress}>
        <Label style={[styles.link, { color: tint }]}>{label}</Label>
      </Press>
    )
  }

  function Stepper({ quantity, name, onStep, small = false }: { quantity: number; name: string; onStep: (by: 1 | -1) => void; small?: boolean }) {
    const high = small ? 28 : 36
    const wide = small ? 28 : 34
    return (
      <View style={[styles.stepper, { borderRadius: small ? 14 : 10, height: high }]}>
        <Press accessibilityLabel={`One less ${name}`} hitSlop={6} onPress={() => onStep(-1)} style={[styles.step, { height: high, width: wide }]}>
          <Icon size={13} source={icons.minus} tint={p.white} />
        </Press>
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={styles.quantity}>
          {quantity}
        </Text>
        <Press accessibilityLabel={`One more ${name}`} bounce hitSlop={6} onPress={() => onStep(1)} style={[styles.step, { height: high, width: wide }]}>
          <Icon size={13} source={icons.plus} tint={p.white} />
        </Press>
      </View>
    )
  }

  /** A chip that is on or off. */
  function Chip({ label, icon, on = false, onPress }: { label: string; icon?: number; on?: boolean; onPress: () => void }) {
    return (
      <Press accessibilityState={{ selected: on }} onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
        {icon !== undefined && <Icon size={14} source={icon} tint={on ? p.white : p.sub} />}
        <Label style={[styles.chipText, on && styles.chipTextOn]}>{label}</Label>
      </Press>
    )
  }

  function SearchBox({
    label,
    value,
    onChange,
    editable,
    hint,
    isSmall = false,
    onVoice,
  }: {
    label: string
    value: string
    onChange: (value: string) => void
    editable: boolean
    /** Shown over the empty box in place of the label, such as words that change. */
    hint?: ReactNode
    /** As low as the search on the first page of B2B. */
    isSmall?: boolean
    onVoice?: () => void
  }) {
    return (
      <View style={[styles.search, isSmall && styles.searchSmall]}>
        <Icon size={isSmall ? 17 : 20} source={icons.search} tint={p.dark} />
        <TextInput
          accessibilityLabel={label}
          autoCorrect={false}
          cursorColor={p.accent}
          editable={editable}
          maxFontSizeMultiplier={1.2}
          maxLength={60}
          onChangeText={onChange}
          placeholder={hint ? undefined : label}
          placeholderTextColor={p.muted}
          returnKeyType="search"
          style={[useContext(Letters), styles.searchInput, isSmall && styles.searchInputSmall]}
          value={value}
        />
        {value === '' && hint ? (
          <View pointerEvents="none" style={styles.hint}>
            {hint}
          </View>
        ) : null}
        {value !== '' && (
          <Press accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChange('')}>
            <Icon size={18} source={icons.close} tint={p.sub} />
          </Press>
        )}
        {onVoice && (
          <Press accessibilityLabel="Search by voice" hitSlop={10} onPress={onVoice}>
            <Icon size={20} source={require('../images/mic.png')} tint={p.dark} />
          </Press>
        )}
      </View>
    )
  }

  /** What a list shows when it failed or is empty. */
  function Notice({ icon = p.emptyIcon, title, body, action }: { icon?: number; title: string; body?: string; action?: { label: string; onPress: (event: GestureResponderEvent) => void } }) {
    return (
      <View accessibilityLiveRegion="polite" style={styles.notice}>
        <View style={styles.noticeIcon}>
          <Icon size={28} source={icon} tint={p.accent} />
        </View>
        <Words style={styles.noticeTitle}>{title}</Words>
        {body ? <Words style={styles.noticeBody}>{body}</Words> : null}
        {action && (
          <Press onPress={action.onPress} style={styles.noticeButton}>
            <Label style={styles.noticeButtonText}>{action.label}</Label>
          </Press>
        )}
      </View>
    )
  }

  const Failed = ({ error, onRetry }: { error: string; onRetry: () => void }) => (
    <Notice action={{ label: 'Try again', onPress: onRetry }} body={error} title="Could not load this" />
  )

  const Loading = () => (
    <View accessibilityLabel="Loading" accessible style={styles.notice}>
      <ActivityIndicator color={p.accent} size="large" />
    </View>
  )

  /** The name of a part of a page, with its mark, and "View All" or something else at the end. */
  function SectionHead({ title, icon, onAll, right }: { title: string; icon?: number; onAll?: () => void; right?: ReactNode }) {
    return (
      <View style={styles.sectionHead}>
        {icon !== undefined && (
          <View style={styles.sectionIcon}>
            <Icon size={16} source={icon} tint={p.accent} />
          </View>
        )}
        <Label accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </Label>
        {onAll && (
          <Press accessibilityLabel={`View all ${title}`} hitSlop={10} onPress={onAll} style={styles.sectionEnd}>
            <Label style={styles.link}>View All</Label>
            <Arrow size={13} tint={p.dark} to="right" />
          </Press>
        )}
        {right && <View style={styles.sectionEnd}>{right}</View>}
      </View>
    )
  }

  /** An icon on a soft square, at the start of a row. */
  function Tile({ icon, size = 40, shade = p.tint, ink = p.accent }: { icon: number; size?: number; shade?: string; ink?: string }) {
    return (
      <View style={[styles.tile, { backgroundColor: shade, borderRadius: size * 0.3, height: size, width: size }]}>
        <Icon size={size * 0.5} source={icon} tint={ink} />
      </View>
    )
  }

  /** A status in a soft pill with a dot. */
  function StatusPill({ label, tone }: { label: string; tone: 'live' | 'done' | 'off' }) {
    const [ink, shade] = { done: p.done, live: [p.dark, p.tint], off: p.off ?? [p.danger, p.dangerTint] }[tone]
    return (
      <View style={[styles.statusPill, { backgroundColor: shade }]}>
        <View style={[styles.statusDot, { backgroundColor: ink }]} />
        <Label style={[styles.statusText, { color: ink }]}>{label}</Label>
      </View>
    )
  }

  /** How far an order is, from top to bottom. `step` is the one it has reached. */
  function Timeline({ names, step }: { names: readonly string[]; step: number }) {
    return (
      <View>
        {names.map((name, i) => {
          const isDone = i < step
          const isNow = i === step
          return (
            <View accessibilityLabel={`${name}${isDone ? ', done' : isNow ? ', now' : ''}`} accessible key={name} style={styles.stage}>
              <View style={styles.stageRail}>
                <View style={[styles.stageDot, isDone && styles.stageDone, isNow && styles.stageNow]}>
                  {(isDone || isNow) && <Icon size={12} source={icons.check} tint={p.white} />}
                </View>
                {i < names.length - 1 && <View style={[styles.stageLine, isDone && styles.stageDone]} />}
              </View>
              <Label style={[styles.stageName, isDone && styles.stageNameDone, isNow && styles.stageNameNow]}>{name}</Label>
            </View>
          )
        })}
      </View>
    )
  }

  /** The order that is on its way, one tap from its page. `raised` keeps it above the cart bar. */
  function LiveBar({ title, body, raised, lift = 0, onPress }: { title: string; body: string; raised: boolean; lift?: number; onPress: () => void }) {
    const { bottom } = useSafeAreaInsets()
    return (
      <Press onPress={onPress} style={[styles.live, { bottom: bottom + lift + (raised ? 80 : 12) }]}>
        <Tile icon={icons.bike} size={36} />
        <View style={styles.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>
            {title}
          </Label>
          <Label adjustsFontSizeToFit={false} style={text.small}>
            {body}
          </Label>
        </View>
        <Label style={styles.link}>Track</Label>
      </Press>
    )
  }

  /** The round cart bar at the bottom. It bumps when the count changes. Shows nothing while the cart is empty. */
  function CartBarView({
    count,
    names,
    about,
    photos = [],
    lift = 0,
    onPress,
  }: {
    count: number
    /** What is in the cart, in words. */
    names: string
    /** "3 items • ₹240" */
    about: string
    /** Up to three photos, the newest first. */
    photos?: string[]
    /** How far above the bottom edge it stands, when the bar at the bottom shows. */
    lift?: number
    onPress: () => void
  }) {
    const { bottom } = useSafeAreaInsets()
    const bump = useAnimatedValue(1)
    const pop = useAnimatedValue(1)
    useEffect(() => {
      if (!count) return
      const spring = (value: Animated.Value, peak: number) =>
        Animated.sequence([
          Animated.timing(value, { duration: 100, toValue: peak, useNativeDriver: true }),
          Animated.spring(value, { friction: 4, tension: 200, toValue: 1, useNativeDriver: true }),
        ])
      Animated.parallel([spring(bump, 1.03), spring(pop, 1.6)]).start()
    }, [bump, count, pop])

    if (!count) return null
    return (
      <Animated.View style={[styles.cartHost, { bottom: bottom + 12 + lift, transform: [{ scale: bump }] }]}>
        <Press accessibilityLabel={`View cart, ${about}`} onPress={onPress} style={styles.cartBar}>
          <View style={styles.cartSheen} />
          <View style={styles.cartThumbs}>
            {photos.length ? (
              photos.map((uri, i) => (
                <View key={uri} style={[styles.cartThumb, i > 0 && styles.cartBehind, { zIndex: 3 - i }]}>
                  <Photo style={styles.cartPhoto} uri={uri} />
                </View>
              ))
            ) : (
              <View style={styles.cartThumb}>
                <Icon size={20} source={icons.bag} tint={p.white} />
              </View>
            )}
            <Animated.View style={[styles.cartBadge, { transform: [{ scale: pop }] }]}>
              <Text maxFontSizeMultiplier={1} style={styles.cartBadgeText}>
                {count > 99 ? '99+' : count}
              </Text>
            </Animated.View>
          </View>
          <View style={styles.fill}>
            <Label adjustsFontSizeToFit={false} style={styles.cartTitle}>
              {names}
            </Label>
            <Appear key={about}>
              <Label style={styles.cartSub}>{about}</Label>
            </Appear>
          </View>
          <View style={styles.cartGo}>
            <Label style={styles.cartGoText}>View cart</Label>
            <Arrow size={15} tint={p.dark} to="right" />
          </View>
        </Press>
      </Animated.View>
    )
  }

  /** Slides up from the bottom. The back button and a tap above it close it. */
  function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
    const { bottom } = useSafeAreaInsets()
    return (
      <Modal animationType="slide" navigationBarTranslucent onRequestClose={onClose} statusBarTranslucent transparent visible>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetPage}>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.sheetSpace} />
          <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 16 }]}>
            <View style={styles.handle} />
            <View style={styles.sheetTop}>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={styles.sheetTitle}>
                {title}
              </Text>
              <Press accessibilityLabel="Close" hitSlop={6} onPress={onClose} style={styles.sheetClose}>
                <Icon size={18} source={icons.close} tint={p.sub} />
              </Press>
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

  function Field({ label, error, style, ...props }: TextInputProps & { label: string; error?: string }) {
    return (
      <View style={style}>
        <Label style={styles.fieldLabel}>{label}</Label>
        <TextInput
          accessibilityLabel={label}
          cursorColor={p.accent}
          maxFontSizeMultiplier={1.2}
          placeholderTextColor={p.muted}
          style={[useContext(Letters), styles.field, error ? styles.fieldWrong : undefined]}
          {...props}
        />
        {error ? <Words style={text.error}>{error}</Words> : null}
      </View>
    )
  }

  /** One of several (a ring with a dot) or any of several (a box with a tick), with a price at the end. */
  function Option({ label, price, on, role, onPress }: { label: string; price?: string; on: boolean; role: 'radio' | 'checkbox'; onPress: () => void }) {
    return (
      <Pressable
        accessibilityLabel={price ? `${label}, ${price}` : label}
        accessibilityRole={role}
        accessibilityState={{ checked: on }}
        onPress={onPress}
        style={styles.option}
      >
        {role === 'radio' ? (
          <View style={[styles.mark, styles.markRound, on && styles.markOn]}>{on && <View style={styles.dot} />}</View>
        ) : (
          <View style={[styles.mark, on && styles.markOn, on && styles.markFilled]}>
            {on && <Icon size={14} source={icons.check} tint={p.white} />}
          </View>
        )}
        <Words style={styles.optionName}>{label}</Words>
        {price && <Label style={styles.optionPrice}>{price}</Label>}
      </Pressable>
    )
  }

  /** The button of a page that stays at the bottom, with what is wrong above it. */
  function Footer({ problem, children }: { problem: string; children: ReactNode }) {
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

  /** Asks why before something is cancelled. `onCancel` throws when the server refuses. */
  function CancelSheet({
    reasons,
    label,
    title = 'Why are you cancelling?',
    onClose,
    onCancel,
  }: {
    reasons: readonly string[]
    title?: string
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
      <Sheet footer={<Btn busy={busy} disabled={!reason} label={label} onPress={() => void cancel()} />} onClose={onClose} title={title}>
        <View accessibilityRole="radiogroup">
          {reasons.map((name) => (
            <Option key={name} label={name} on={name === reason} onPress={() => setReason(name)} role="radio" />
          ))}
        </View>
        {error !== '' && <Words style={text.error}>{error}</Words>}
      </Sheet>
    )
  }

  /** One banner. The picture settles and the words rise when it comes to the front. */
  function BannerCard({ banner, wide, high, round, isInFront }: { banner: Banner; wide: number; high: number; round: number; isInFront: boolean }) {
    const front = useAnimatedValue(isInFront ? 1 : 0)
    useEffect(() => {
      Animated.timing(front, { duration: isInFront ? 420 : 160, toValue: isInFront ? 1 : 0, useNativeDriver: true }).start()
    }, [front, isInFront])
    const [row = 'center', column = 'left'] = (banner.position ?? 'center-left').split('-')
    const place = {
      alignItems: ({ center: 'center', left: 'flex-start', right: 'flex-end' } as const)[column as 'left'],
      justifyContent: ({ bottom: 'flex-end', center: 'center', top: 'flex-start' } as const)[row as 'top'],
    }
    const textAlign = column === 'center' ? 'center' : column === 'right' ? 'right' : 'left'
    const tone = banner.accent ?? p.accent
    const card = (
      <View style={[styles.banner, { borderRadius: round, height: high, width: wide }]}>
        <Animated.View style={{ transform: [{ scale: front.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }) }] }}>
          {typeof banner.image === 'number' ? (
            <Image source={banner.image} style={{ height: high, width: wide }} />
          ) : (
            <Photo style={{ height: high, width: wide }} uri={banner.image} />
          )}
        </Animated.View>
        {banner.needsShade && <View style={styles.bannerShade} />}
        <View pointerEvents="none" style={[styles.bannerWords, place]}>
          <Animated.View
            style={[
              styles.bannerBlock,
              { alignItems: place.alignItems, maxWidth: column === 'center' ? '86%' : '62%' },
              { opacity: front, transform: [{ translateY: front.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] },
            ]}
          >
            {banner.badge ? (
              <View style={[styles.bannerBadge, { backgroundColor: tone }]}>
                <Label style={styles.bannerBadgeText}>{banner.badge}</Label>
              </View>
            ) : null}
            {banner.title ? (
              <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.bannerTitle, { textAlign }]}>
                {banner.title}
              </Label>
            ) : null}
            {banner.subtitle ? (
              <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[styles.bannerSub, { textAlign }]}>
                {banner.subtitle}
              </Label>
            ) : null}
            {banner.onPress && banner.cta ? (
              <View style={[styles.bannerButton, { backgroundColor: tone }]}>
                <Label style={styles.bannerButtonText}>{banner.cta}</Label>
                <Arrow size={12} tint={p.white} to="right" />
              </View>
            ) : null}
          </Animated.View>
        </View>
      </View>
    )
    const label = banner.label ?? [banner.badge, banner.title, banner.subtitle].filter(Boolean).join('. ')
    return banner.onPress ? (
      <Press accessibilityLabel={label} onPress={banner.onPress}>
        {card}
      </Press>
    ) : (
      <View accessibilityLabel={label} accessible>
        {card}
      </View>
    )
  }

  /**
   * The banners of a first page as a strip: one at a time, sliding by itself every few seconds.
   * It waits a while after the customer has moved it. Shows nothing when there are no banners.
   * `ratio` is its height for a width of 1, `round` the radius of its corners.
   */
  function Banners({ banners, dots = true, ratio = 0.52, round = 22 }: { banners: Banner[]; dots?: boolean; ratio?: number; round?: number }) {
    const strip = useRef<ComponentRef<typeof ScrollView>>(null)
    const moved = useRef({ at: 0, index: 0 })
    const [wide, setWide] = useState(0)
    const [index, setIndex] = useState(0)
    const count = banners.length
    const step = wide + BANNER_GAP

    useEffect(() => {
      if (count < 2 || !wide) return
      const timer = setInterval(() => {
        if (Date.now() < moved.current.at + RESUME_MS) return
        const next = (moved.current.index + 1) % count
        moved.current.index = next
        setIndex(next)
        strip.current?.scrollTo({ animated: true, x: next * step })
      }, SLIDE_MS)
      return () => clearInterval(timer)
    }, [count, step, wide])

    if (!count) return null
    const shown = Math.min(index, count - 1)
    return (
      <View onLayout={(event) => setWide(event.nativeEvent.layout.width)} style={styles.banners}>
        {wide > 0 && (
          <ScrollView
            decelerationRate="fast"
            disableIntervalMomentum
            horizontal
            onScroll={(event) => {
              const at = Math.max(0, Math.min(count - 1, Math.round(event.nativeEvent.contentOffset.x / step)))
              if (at !== moved.current.index) {
                moved.current.index = at
                setIndex(at)
              }
            }}
            onScrollBeginDrag={() => {
              moved.current.at = Date.now()
            }}
            ref={strip}
            scrollEventThrottle={64}
            showsHorizontalScrollIndicator={false}
            snapToInterval={step}
            style={{ height: Math.round(wide * ratio) }}
          >
            {banners.map((banner, i) => (
              <View key={banner.id} style={i > 0 && styles.bannerNext}>
                <BannerCard banner={banner} high={Math.round(wide * ratio)} isInFront={i === shown} round={round} wide={wide} />
              </View>
            ))}
          </ScrollView>
        )}
        {dots && count > 1 && (
          <View aria-hidden style={styles.bannerDots}>
            {banners.map((banner, i) => (
              <View key={banner.id} style={[styles.bannerDot, i === shown && styles.bannerDotOn]} />
            ))}
          </View>
        )}
      </View>
    )
  }

  /**
   * The bar at the bottom of a module's main pages. It floats over the page and a soft pill slides to the open one.
   * With `isFull` it fills the bottom of the screen from side to side, and only the colour shows the open one.
   */
  function TabBar({ tabs, active, isFull = false, onPress }: { tabs: Tab[]; active: string; isFull?: boolean; onPress: (key: string) => void }) {
    const { bottom } = useSafeAreaInsets()
    const [wide, setWide] = useState(0)
    const at = Math.max(0, tabs.findIndex((tab) => tab.key === active))
    const x = useAnimatedValue(at)
    useEffect(() => {
      Animated.spring(x, { friction: 9, tension: 140, toValue: at, useNativeDriver: true }).start()
    }, [at, x])
    const slot = wide > 0 ? (wide - TAB_PAD * 2) / tabs.length : 0
    return (
      <View accessibilityRole="tablist" onLayout={(event) => setWide(event.nativeEvent.layout.width)} style={[styles.tabBar, isFull ? [styles.tabBarFull, { height: 62 + bottom, paddingBottom: bottom }] : { bottom: bottom + 8 }]}>
        {!isFull && slot > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[styles.tabPill, { transform: [{ translateX: Animated.add(TAB_PAD + 3, Animated.multiply(x, slot)) }], width: slot - 6 }]}
          />
        )}
        {tabs.map((tab) => {
          const isOn = tab.key === active
          return (
            <Press
              accessibilityLabel={tab.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: isOn }}
              key={tab.key}
              onPress={() => onPress(tab.key)}
              style={styles.tab}
            >
              <Icon size={22} source={tab.icon} tint={isOn ? p.dark : p.sub} />
              <Label style={[styles.tabLabel, isOn && styles.tabLabelOn]}>{tab.label}</Label>
            </Press>
          )
        })}
      </View>
    )
  }

  return {
    Arrow,
    Banners,
    Bone,
    Btn,
    CancelSheet,
    CartBarView,
    Chip,
    Failed,
    Field,
    Footer,
    Header,
    IconButton,
    LiveBar,
    Loading,
    Notice,
    Option,
    Photo,
    SearchBox,
    SectionHead,
    Sheet,
    StatusPill,
    Stepper,
    TabBar,
    TextLink,
    Tile,
    Timeline,
    Words,
    box,
    text,
  }
}
