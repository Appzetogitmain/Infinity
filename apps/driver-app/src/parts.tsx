import { useEffect, useRef, useState } from 'react'
import type { ComponentRef, ReactNode } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import type { TextInputProps, TextProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { icons } from './modules/mobility/icons'
import { Header, Icon, Label, color } from './ui'

/** Pieces that several pages of the Driver app use. The basic controls are in ui.tsx. */
export function Words({ style, ...props }: TextProps) {
  return <Text maxFontSizeMultiplier={1.3} style={[styles.words, style]} {...props} />
}

/** A reason why something did not work. Nothing shows while there is none. */
export function Problem({ text }: { text: string | undefined }) {
  if (!text) return null
  return (
    <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3} style={styles.problem}>
      {text}
    </Text>
  )
}

/** A quiet button next to the yellow main button. */
export function SmallButton({
  label,
  icon,
  tone = 'plain',
  disabled = false,
  onPress,
}: {
  label: string
  icon?: number
  tone?: 'plain' | 'danger'
  disabled?: boolean
  onPress: () => void
}) {
  const tint = tone === 'danger' ? color.error : color.text
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.small,
        tone === 'danger' && styles.danger,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      {icon !== undefined && <Icon size={19} source={icon} tint={tint} />}
      <Label style={[styles.smallText, { color: tint }]}>{label}</Label>
    </Pressable>
  )
}

/** One of several answers. */
export function Chip({ label, chosen = false, disabled = false, onPress }: { label: string; chosen?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: chosen }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, chosen && styles.chosen, (pressed || disabled) && styles.pressed]}
    >
      <Label style={styles.chipText}>{label}</Label>
    </Pressable>
  )
}
export const Chips = ({ children }: { children: ReactNode }) => <View style={styles.chips}>{children}</View>

/** A line that opens a page or does something. */
export function Entry({ icon, title, text, right, onPress }: { icon: number; title: string; text?: string; right?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityLabel={title} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
      <View style={styles.entryIcon}>
        <Icon size={21} source={icon} tint={color.amber} />
      </View>
      <View style={styles.fill}>
        <Label style={styles.entryTitle}>{title}</Label>
        {text !== undefined && <Label style={styles.muted}>{text}</Label>}
      </View>
      {right !== undefined && <Label style={styles.entryRight}>{right}</Label>}
    </Pressable>
  )
}

/** Loading, a reason with a new try, or the page. */
export function State({ error, onRetry }: { error: string | undefined; onRetry: () => void }) {
  return (
    <View style={styles.state}>
      {error ? (
        <>
          <Problem text={error} />
          <SmallButton label="Try again" onPress={onRetry} />
        </>
      ) : (
        <ActivityIndicator accessibilityLabel="Loading" color={color.amber} size="large" />
      )}
    </View>
  )
}

/** The time now, for a countdown. It changes every second. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Makes room for the keyboard. Measured on the screen, as a page can stand below the top bar. */
function KeyboardRoom({ children }: { children: ReactNode }) {
  const box = useRef<ComponentRef<typeof View>>(null)
  const [top, setTop] = useState(0)
  return (
    <View onLayout={() => box.current?.measureInWindow((_x, y) => setTop(y))} ref={box} style={styles.page}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={styles.fill}>
        {children}
      </KeyboardAvoidingView>
    </View>
  )
}

/** The handle on top of a panel over a map. It makes the panel small and opens it again. */
export function Grip({ isSmall, what, onPress }: { isSmall: boolean; what: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={isSmall ? `Show ${what}` : 'Show more of the map'}
      accessibilityRole="button"
      accessibilityState={{ expanded: !isSmall }}
      hitSlop={{ top: 12 }}
      onPress={onPress}
      style={styles.grip}
    >
      <View style={styles.handle} />
      <View style={[styles.gripIcon, isSmall && styles.turned]}>
        <Icon size={20} source={icons.back} tint={color.textMuted} />
      </View>
    </Pressable>
  )
}

/** The turning wheel when someone pulls a page down. Undefined for a page that has nothing to load. */
export function usePull(onRefresh?: () => Promise<unknown>) {
  const [isPulled, setIsPulled] = useState(false)
  if (!onRefresh) return undefined
  const refresh = () => {
    setIsPulled(true)
    void onRefresh().finally(() => setIsPulled(false))
  }
  return <RefreshControl colors={[color.amber]} onRefresh={refresh} refreshing={isPulled} tintColor={color.amber} />
}

export function Page({
  title,
  subtitle,
  onBack,
  children,
  footer,
  map,
  right,
  fold,
  part,
  onRefresh,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  children: ReactNode
  footer?: ReactNode
  /** Fills the top of the page. The title then stands in a panel below it. */
  map?: ReactNode
  /** Lets the driver make the panel below the map small. Then only the title and `brief` stay. */
  fold?: { isSmall: boolean; onPress: () => void; what: string; brief?: ReactNode }
  /** Which part of a trip runs. A new part starts at the top of the panel. */
  part?: string
  /** Stands at the end of the title. */
  right?: ReactNode
  /** Runs when someone pulls the page down. */
  onRefresh?: () => Promise<unknown>
}) {
  const insets = useSafeAreaInsets()
  const pull = usePull(onRefresh)
  const [room, setRoom] = useState(0)
  if (map) {
    const isSmall = fold?.isSmall === true
    // The open panel leaves the map 236 points. A number, as Android keeps an old flex basis when a panel folds and opens.
    const height = Math.max(415, room - insets.top - 236 + 24)
    return (
      <KeyboardRoom>
        <View onLayout={(event) => setRoom(event.nativeEvent.layout.height)} style={styles.fill}>
          <View style={[styles.map, { minHeight: insets.top + 24 }]}>
            {map}
            <View pointerEvents="none" style={[styles.mapTop, { height: insets.top + 50 }]} />
            {onBack && (
              <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={onBack} style={[styles.back, { top: insets.top + 10 }]}>
                <Icon size={24} source={icons.back} tint={color.text} />
              </Pressable>
            )}
          </View>
          <View style={[styles.panel, !isSmall && { height }]}>
            {fold && <Grip isSmall={isSmall} onPress={fold.onPress} what={fold.what} />}
            <View style={[styles.panelTop, fold && styles.belowGrip]}>
              <Label accessibilityRole="header" style={styles.panelTitle}>
                {title}
              </Label>
              {subtitle !== undefined && <Label style={styles.muted}>{subtitle}</Label>}
            </View>
            {isSmall && <View style={styles.brief}>{fold?.brief}</View>}
            {/* It stays while hidden, so a code typed there is not lost. */}
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={pull} key={part} showsVerticalScrollIndicator={false} style={isSmall ? styles.hidden : styles.fill}>
              {children}
            </ScrollView>
            {footer}
          </View>
        </View>
      </KeyboardRoom>
    )
  }
  return (
    <KeyboardRoom>
      <Header onBack={onBack} right={right} subtitle={subtitle} title={title} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={pull} showsVerticalScrollIndicator={false} style={styles.fill}>
        {children}
      </ScrollView>
      {footer}
    </KeyboardRoom>
  )
}

/** One place of a trip or delivery. A line joins it to the next one. */
export function Stop({ label, place, hasNext = false, isDrop = false }: { label: string; place: string; hasNext?: boolean; isDrop?: boolean }) {
  return (
    <View accessible style={styles.stop}>
      <View style={styles.rail}>
        <View style={[styles.dot, isDrop && styles.dropDot]} />
        {hasNext && <View style={styles.join} />}
      </View>
      <View style={[styles.fill, hasNext && styles.apart]}>
        <Label style={styles.muted}>{label}</Label>
        <Words style={styles.place}>{place}</Words>
      </View>
    </View>
  )
}

/** Which part of a trip or delivery runs now. */
export function Progress({ parts, done }: { parts: string[]; done: number }) {
  return (
    <View accessibilityLabel={`Part ${done} of ${parts.length}: ${parts[done - 1]}`} accessible style={styles.progress}>
      {parts.map((part, i) => (
        <View key={part} style={styles.fill}>
          <View style={[styles.part, i < done && styles.partDone]} />
          <Label style={[styles.partText, i === done - 1 && styles.partNow]}>{part}</Label>
        </View>
      ))}
    </View>
  )
}

/** Room for a few sentences. */
export function TextBox({ label, ...props }: Omit<TextInputProps, 'style' | 'multiline'> & { label: string }) {
  return (
    <View style={styles.box}>
      <Label style={styles.muted}>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        cursorColor={color.amber}
        maxFontSizeMultiplier={1.3}
        multiline
        style={styles.boxInput}
        {...props}
      />
    </View>
  )
}

/** A question from the bottom of the screen. With `isFold`, closing only makes it small. */
export function Sheet({ title, isFold = false, onClose, children }: { title: string; isFold?: boolean; onClose: () => void; children: ReactNode }) {
  const close = isFold ? 'Make small' : 'Close'
  const { bottom } = useSafeAreaInsets()
  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent transparent visible>
      <Pressable accessibilityLabel={close} accessibilityRole="button" onPress={onClose} style={styles.shade} />
      <View style={[styles.sheet, { paddingBottom: bottom + 20 }]}>
        <View style={styles.sheetTop}>
          <Label accessibilityRole="header" style={styles.sheetTitle}>{title}</Label>
          <Pressable accessibilityLabel={close} accessibilityRole="button" hitSlop={12} onPress={onClose}>
            <Icon size={22} source={isFold ? icons.back : icons.x} tint={color.textMuted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={styles.sheetScroll}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  )
}

export const styles = StyleSheet.create({
  map: { flex: 1 },
  mapTop: {
    experimental_backgroundImage: 'linear-gradient(180deg, #14130FB3 0%, #14130F00 100%)',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  back: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 24,
    boxShadow: '3px 0px 12px #14130F4D',
    height: 48,
    justifyContent: 'center',
    left: 14,
    position: 'absolute',
    transform: [{ rotate: '90deg' }],
    width: 48,
  },
  panel: {
    backgroundColor: color.page,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    boxShadow: '0px -6px 24px #14130F33',
    flexShrink: 1,
    marginTop: -24,
    overflow: 'hidden',
  },
  brief: { padding: 16, paddingBottom: 38 }, // the tab bar lies over the last 22 points
  hidden: { display: 'none' },
  belowGrip: { paddingTop: 0 },
  grip: { alignItems: 'center', height: 32, justifyContent: 'center' },
  handle: { backgroundColor: '#D8D4C8', borderRadius: 3, height: 5, width: 46 },
  gripIcon: { position: 'absolute', right: 18, top: 8 },
  turned: { transform: [{ rotate: '180deg' }] },
  panelTop: { borderBottomColor: color.line, borderBottomWidth: 1, paddingBottom: 13, paddingHorizontal: 20, paddingTop: 18 },
  panelTitle: { color: color.text, fontSize: 22, fontWeight: '700' },
  fill: { flex: 1 },
  page: { backgroundColor: color.page, flex: 1 },
  content: { gap: 14, padding: 16, paddingBottom: 46 },
  pressed: { opacity: 0.55 },
  words: { color: color.text, fontSize: 15, lineHeight: 21 },
  muted: { color: color.textMuted, fontSize: 13 },
  strong: { color: color.text, fontSize: 16, fontWeight: '600' },
  big: { color: color.text, fontSize: 26, fontWeight: '700' },
  problem: { color: color.error, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },

  small: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderRadius: 15,
    flexDirection: 'row',
    flexGrow: 1,
    gap: 8,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  danger: { backgroundColor: '#FDE9EE' },
  smallText: { fontSize: 14.5, fontWeight: '600' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  chip: {
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 20,
    borderWidth: 1.4,
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 15,
  },
  chosen: { backgroundColor: color.tint, borderColor: color.yellow },
  chipText: { color: color.text, fontSize: 14, fontWeight: '600' },

  entry: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 20,
    boxShadow: '0px 6px 20px #3D300014',
    flexDirection: 'row',
    gap: 13,
    padding: 13,
  },
  entryIcon: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  entryTitle: { color: color.text, fontSize: 15.5, fontWeight: '600' },
  entryRight: { color: color.text, fontSize: 15.5, fontWeight: '600' },

  box: { gap: 7 },
  boxInput: {
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 17,
    borderWidth: 1,
    color: color.text,
    fontSize: 15.5,
    maxHeight: 180,
    minHeight: 92,
    padding: 14,
    textAlignVertical: 'top',
  },

  place: { fontWeight: '600' },
  stop: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', paddingTop: 4, width: 14 },
  dot: { borderColor: color.success, borderRadius: 7, borderWidth: 4, height: 14, width: 14 },
  dropDot: { borderColor: color.error, borderRadius: 3 },
  join: { backgroundColor: color.line, flex: 1, marginTop: 4, width: 2 },
  apart: { paddingBottom: 14 },
  progress: { flexDirection: 'row', gap: 7 },
  part: { backgroundColor: color.line, borderRadius: 3, height: 6 },
  partDone: { backgroundColor: color.yellow },
  partText: { color: color.textMuted, fontSize: 12, marginTop: 6 },
  partNow: { color: color.text, fontWeight: '600' },

  state: { gap: 14, paddingHorizontal: 24, paddingVertical: 44 },
  shade: { backgroundColor: '#14130F80', flex: 1 },
  sheet: { backgroundColor: color.white, borderTopLeftRadius: 26, borderTopRightRadius: 26, gap: 14, maxHeight: '88%', padding: 20 },
  sheetScroll: { flexGrow: 0 },
  sheetContent: { gap: 14 },
  sheetTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  sheetTitle: { color: color.text, flexShrink: 1, fontSize: 19, fontWeight: '700' },
})
