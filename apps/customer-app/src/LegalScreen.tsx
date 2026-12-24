import { Animated, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { legalStatus } from './legal'
import type { LegalPage } from './legal'
import { RevealScreen, rise } from './RevealScreen'
import { Icon, Label, Text, color, themed, tone } from './ui'

/** A long legal text in numbered sections. */
export function LegalScreen({
  page,
  icon,
  from,
  onClose,
}: {
  page: LegalPage
  icon: number
  from: { x: number; y: number }
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()

  return (
    <RevealScreen from={from} onClose={onClose} title={page.title} white>
      {(during) => (
        <Animated.View style={[styles.fill, rise(during, 0.45)]}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.top}>
              <View style={styles.badge}>
                <Icon source={icon} size={24} tint={color.brand} />
              </View>
              <View style={styles.fill}>
                <Text style={styles.summary}>{page.summary}</Text>
                <Label style={styles.status}>{legalStatus}</Label>
              </View>
            </View>

            {page.sections.map(({ title, text }, i) => (
              <View key={title} style={styles.section}>
                <View style={styles.heading}>
                  <View style={styles.number}>
                    <Label style={styles.numberText}>{i + 1}</Label>
                  </View>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    {title}
                  </Text>
                </View>
                {text.map((part, n) =>
                  typeof part === 'string' ? (
                    <Text key={n} style={styles.text}>
                      {part}
                    </Text>
                  ) : (
                    part.map((bullet) => (
                      <View key={bullet} style={styles.bullet}>
                        <View style={styles.dot} />
                        <Text style={[styles.text, styles.fill]}>{bullet}</Text>
                      </View>
                    ))
                  )
                )}
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      )}
    </RevealScreen>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: spacing.sm },

  top: { alignItems: 'center', flexDirection: 'row', gap: 14, paddingBottom: 18 },
  badge: {
    alignItems: 'center',
    backgroundColor: tone('#D9F5EC'),
    borderRadius: 26,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  summary: { color: '#00002B', fontSize: 15, fontWeight: '700', lineHeight: 21 },
  status: { color: color.textMuted, fontSize: 12.5, marginTop: 4 },

  section: { borderColor: tone('#E6F3EE'), borderTopWidth: 1, gap: 9, paddingVertical: 18 },
  heading: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  number: {
    alignItems: 'center',
    backgroundColor: tone('#D9F5EC'),
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  numberText: { color: color.brand, fontSize: 12.5, fontWeight: '800' },
  sectionTitle: { color: '#00002B', flex: 1, fontSize: 15.5, fontWeight: '700' },
  text: { color: color.textMuted, fontSize: 14, lineHeight: 21 },
  bullet: { flexDirection: 'row', gap: 10 },
  dot: { backgroundColor: color.brand, borderRadius: 3, height: 6, marginTop: 8, width: 6 },
}))
