import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native'
import { Icon, Label, color, themed } from '../../ui'
import { Footer, Header, Words, box, icons, text, useBack } from './parts'

/** A booking in steps. Going back shows the step before, and leaves only from the first. */
export function StepPage({
  title,
  steps,
  step,
  error = '',
  footer,
  onBack,
  children,
}: {
  title: string
  steps: string[]
  step: number
  error?: string
  footer: ReactNode
  onBack: () => void
  children: ReactNode
}) {
  useBack(onBack)
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <Header onBack={onBack} title={title} />
      <View style={styles.steps}>
        <Label style={text.small}>
          Step {step + 1} of {steps.length} · {steps[step]}
        </Label>
        <View style={styles.bars}>
          {steps.map((name, i) => (
            <View key={name} style={[styles.bar, i <= step && styles.barOn]} />
          ))}
        </View>
      </View>
      <ScrollView contentContainerStyle={box.content} key={step} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      <Footer error={error}>{footer}</Footer>
    </KeyboardAvoidingView>
  )
}

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={box.gap}>
    <Label accessibilityRole="header" style={text.strong}>
      {title}
    </Label>
    {children}
  </View>
)

type End = { label: string; value: string | undefined; empty: string; onPress: () => void }
/** Where from and where to, one card. */
export function Ends({ from, to, error }: { from: End; to: End; error: string }) {
  const row = ({ label, value, empty, onPress }: End, tint: string) => (
    <Pressable accessibilityLabel={`${label}: ${value ?? empty}`} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.end, pressed && styles.pressed]}>
      <View style={[styles.dot, { backgroundColor: tint }]} />
      <View style={box.fill}>
        <Label style={text.small}>{label}</Label>
        <Words style={value ? styles.place : styles.empty}>{value ?? empty}</Words>
      </View>
      <Icon size={18} source={icons.edit} tint={color.textMuted} />
    </Pressable>
  )
  return (
    <View style={box.card}>
      {row(from, color.success)}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <View style={styles.line} />
      {row(to, color.red)}
    </View>
  )
}

/** Everything that was chosen, to check it. Empty lines are left out. */
export const Summary = ({ lines }: { lines: [name: string, value: string | undefined][] }) => (
  <View style={box.card}>
    {lines
      .filter(([, value]) => value)
      .map(([name, value]) => (
        <View key={name} style={styles.fact}>
          <Words style={styles.factName}>{name}</Words>
          <Words style={styles.factValue}>{value}</Words>
        </View>
      ))}
  </View>
)

export function Counter({ value, min = 1, max, name, onChange }: { value: number; min?: number; max: number; name: string; onChange: (value: number) => void }) {
  const button = (by: number, icon: number, label: string) => {
    const isOff = value + by < min || value + by > max
    return (
      <Pressable accessibilityLabel={label} accessibilityRole="button" disabled={isOff} onPress={() => onChange(value + by)} style={({ pressed }) => [styles.count, (pressed || isOff) && styles.pressed]}>
        <Icon size={18} source={icon} tint={color.text} />
      </Pressable>
    )
  }
  return (
    <View style={styles.counter}>
      {button(-1, icons.minus, `Fewer ${name}`)}
      <Label style={styles.counted}>{String(value)}</Label>
      {button(1, icons.plus, `More ${name}`)}
    </View>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.45 },
  steps: { backgroundColor: color.white, gap: 8, paddingBottom: 12, paddingHorizontal: 16, paddingTop: 10 },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { backgroundColor: color.line, borderRadius: 2, flex: 1, height: 4 },
  barOn: { backgroundColor: color.brand },
  end: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 50 },
  dot: { borderRadius: 6, height: 12, width: 12 },
  place: { color: color.text, fontSize: 14.5, fontWeight: '600' },
  empty: { color: color.textMuted, fontSize: 14.5, fontWeight: '600' },
  line: { backgroundColor: color.line, height: 1 },
  fact: { flexDirection: 'row', gap: 12 },
  factName: { width: 76 },
  factValue: { color: color.text, flex: 1, fontWeight: '600' },
  counter: { alignItems: 'center', flexDirection: 'row', gap: 18 },
  count: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 22, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  counted: { color: color.text, fontSize: 20, fontWeight: '800', minWidth: 28, textAlign: 'center' },
}))
