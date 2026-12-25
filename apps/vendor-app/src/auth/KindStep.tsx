import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { ArrowRight, Handshake, ShieldCheck } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { partnerTypes } from '../partners'
import type { PartnerType } from '../partners'
import { colors, fs, shadow } from '../theme'
import { commonPhoto, kinds } from './kinds'
import { Hero, IconCircle, Steps, Waves } from './ui'

/** The first screen: a button for every business. The answer is the business the app opens after the code. */
export function KindStep({ signedIn, onChoose }: {
  /** Already logged in and only changing the kind: no number or code comes after, so the buttons say "Continue". */
  signedIn: boolean
  onChoose: (kind: PartnerType) => void
}) {
  const { bottom } = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const action = signedIn ? 'Continue' : 'Register / Log in'

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <ScrollView bounces={false} contentContainerStyle={styles.grow} showsVerticalScrollIndicator={false}>
        <Hero
          height={Math.round(height * 0.3)}
          icon={Handshake}
          image={commonPhoto}
          left
          overlap={4}
          rounded
          subtitle={signedIn ? 'Choose your business.' : 'Choose your business to register. Already registered? Choose the same one and log in with your number.'}
          title="Join as a Partner"
        />
        <View style={[styles.body, { paddingBottom: bottom + 96 }]}>
          <Waves height={90} />
          {!signedIn && (
            <View style={styles.steps}>
              <Steps at={0} />
            </View>
          )}

          {/* Two in a row. The last one is alone and takes the whole row. */}
          <View style={styles.cards}>
            {partnerTypes.map((kind) => {
              const { business, examples, Icon } = kinds[kind]
              return (
                <Pressable
                  accessibilityLabel={`${business}, ${action.toLowerCase()}`}
                  accessibilityRole="button"
                  key={kind}
                  onPress={() => onChoose(kind)}
                  style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                >
                  <View style={styles.top}>
                    <IconCircle size={38}>
                      <Icon color={colors.primary} size={20} />
                    </IconCircle>
                    <Text numberOfLines={2} style={styles.name}>{business}</Text>
                  </View>
                  <Text numberOfLines={2} style={styles.examples}>{examples}</Text>
                  {/* The whole card is the button. This one only looks like it. */}
                  <View style={styles.cta}>
                    <Text numberOfLines={1} style={styles.ctaText}>{action}</Text>
                    <ArrowRight color={colors.white} size={14} />
                  </View>
                </Pressable>
              )
            })}
          </View>

          <View style={styles.note}>
            <ShieldCheck color={colors.primary} size={16} />
            <Text style={styles.noteText}>Every registration is checked by our team before your account goes live.</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, flex: 1 },
  grow: { flexGrow: 1 },
  pressed: { opacity: 0.6 },
  body: { flexGrow: 1 },
  steps: { marginTop: 14 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14, paddingHorizontal: 16 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, flexBasis: '45%', flexGrow: 1, gap: 8, padding: 10, ...shadow },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  name: { color: colors.text, flex: 1, fontSize: fs.card, fontWeight: '700', lineHeight: 18 },
  examples: { color: colors.textSecondary, flexGrow: 1, fontSize: fs.label, lineHeight: 15 },
  cta: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 18, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 36, paddingHorizontal: 8 },
  ctaText: { color: colors.white, flexShrink: 1, fontSize: fs.secondary, fontWeight: '600' },
  note: { alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center', marginHorizontal: 20, marginTop: 22 },
  noteText: { color: colors.textSecondary, flexShrink: 1, fontSize: fs.secondary, lineHeight: 17 },
})
