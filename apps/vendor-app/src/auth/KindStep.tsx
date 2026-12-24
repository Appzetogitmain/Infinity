import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { ArrowRight, Check, ChevronRight, Handshake, ShieldCheck } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { partnerModules } from '../partners'
import type { PartnerType } from '../partners'
import { colors, fs, shadow } from '../theme'
import { commonPhoto, kinds } from './kinds'
import { Hero, IconCircle, Steps, Waves } from './ui'

/** The two kinds with a shop get a card each, side by side. The service provider gets the line under them. */
const shops = ['restaurant', 'seller'] as const

const Point = ({ lines, children }: { lines?: number; children: string }) => (
  <View style={styles.point}>
    <IconCircle size={14}>
      <Check color={colors.primary} size={9} strokeWidth={3.5} />
    </IconCircle>
    <Text numberOfLines={lines} style={styles.pointText}>{children}</Text>
  </View>
)

/** The first screen: what kind of partner are you? The answer is the business the app opens after the code. */
export function KindStep({ signedIn, onChoose }: {
  /** Already logged in and only changing the kind: no number or code comes after, so the buttons say "Continue". */
  signedIn: boolean
  onChoose: (kind: PartnerType) => void
}) {
  const { bottom } = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const action = signedIn ? 'Continue' : 'Register now'
  // A kind can be chosen once its module is listed in `partners.tsx`.
  const isReady = (kind: PartnerType) => Boolean(partnerModules[kind])
  const label = (kind: PartnerType) => (isReady(kind) ? `${kinds[kind].name}, ${action.toLowerCase()}` : `${kinds[kind].name}, coming soon`)
  const service = kinds.service
  const ServiceIcon = service.Icon

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <ScrollView bounces={false} contentContainerStyle={styles.grow} showsVerticalScrollIndicator={false}>
        <Hero
          height={Math.round(height * 0.34)}
          icon={Handshake}
          image={commonPhoto}
          left
          overlap={4}
          rounded
          subtitle={signedIn ? 'Choose what you run.' : 'Choose what you run. Already registered? Pick the same type and sign in with your number.'}
          title="Join as a Partner"
        />
        <View style={[styles.body, { paddingBottom: bottom + 96 }]}>
          <Waves height={90} />
          {!signedIn && (
            <View style={styles.steps}>
              <Steps at={0} />
            </View>
          )}

          <View style={styles.cards}>
            {shops.map((kind) => {
              const { name, points, Icon, art } = kinds[kind]
              const ready = isReady(kind)
              return (
                <Pressable
                  accessibilityLabel={label(kind)}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !ready }}
                  disabled={!ready}
                  key={kind}
                  onPress={() => onChoose(kind)}
                  style={({ pressed }) => [styles.card, styles.shop, pressed && styles.pressed]}
                >
                  <View style={styles.art}>
                    <Image accessibilityIgnoresInvertColors source={art} style={styles.fill} />
                    <View style={styles.badge}>
                      <IconCircle size={28} solid>
                        <Icon color={colors.white} size={15} />
                      </IconCircle>
                    </View>
                  </View>
                  <View style={styles.shopBody}>
                    <Text style={styles.name}>{name.replace(' ', '\n')}</Text>
                    <View style={styles.points}>
                      {points.map((point) => <Point key={point} lines={1}>{point}</Point>)}
                    </View>
                    {/* The whole card is the button. This one only looks like it. */}
                    <View style={[styles.cta, !ready && styles.ctaOff]}>
                      <Text numberOfLines={1} style={[styles.ctaText, !ready && styles.ctaTextOff]}>{ready ? action : 'Coming soon'}</Text>
                      {ready && <ArrowRight color={colors.white} size={14} />}
                    </View>
                  </View>
                </Pressable>
              )
            })}
          </View>

          {/* Home services: a person who goes to the customer's address, with no shop. */}
          <Pressable
            accessibilityLabel={label('service')}
            accessibilityRole="button"
            accessibilityState={{ disabled: !isReady('service') }}
            disabled={!isReady('service')}
            onPress={() => onChoose('service')}
            style={({ pressed }) => [styles.card, styles.service, pressed && styles.pressed]}
          >
            <View style={[styles.art, styles.serviceArt]}>
              <Image accessibilityIgnoresInvertColors source={service.art} style={styles.fill} />
              <View style={styles.badge}>
                <IconCircle size={26} solid>
                  <ServiceIcon color={colors.white} size={14} />
                </IconCircle>
              </View>
            </View>
            <View style={styles.serviceText}>
              <Text style={styles.name}>{service.name}</Text>
              {service.points.map((point) => <Point key={point}>{point}</Point>)}
            </View>
            {isReady('service') ? <ChevronRight color={colors.textSecondary} size={20} /> : <Text style={styles.soon}>Coming soon</Text>}
          </Pressable>

          <View style={styles.note}>
            <Text style={styles.noteTitle}>Your business, in one app</Text>
            <Text style={styles.noteText}>Manage your orders, menu and payouts all in one place.</Text>
            <View style={styles.noteRow}>
              <ShieldCheck color={colors.primary} size={16} />
              <Text style={[styles.noteText, styles.noteRowText]}>Every application is checked by our team before your account goes live.</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, flex: 1 },
  grow: { flexGrow: 1 },
  fill: { height: '100%', width: '100%' },
  pressed: { opacity: 0.6 },
  body: { flexGrow: 1 },
  steps: { marginTop: 14 },
  cards: { flexDirection: 'row', gap: 10, marginTop: 14, paddingHorizontal: 16 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 22, borderWidth: 1, padding: 5, ...shadow },
  shop: { flex: 1 },
  art: { backgroundColor: colors.soft, borderRadius: 17, height: 124, overflow: 'hidden' },
  badge: { left: 8, position: 'absolute', top: 8 },
  shopBody: { flexGrow: 1, paddingBottom: 4, paddingHorizontal: 6, paddingTop: 9 },
  name: { color: colors.text, fontSize: fs.section, fontWeight: '700', lineHeight: 21 },
  points: { flexGrow: 1, gap: 4, marginBottom: 9, marginTop: 6 },
  point: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  pointText: { color: colors.textSecondary, flex: 1, fontSize: fs.label, lineHeight: 15 },
  cta: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 19, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 38, paddingHorizontal: 10 },
  ctaOff: { backgroundColor: colors.surfaceLight },
  ctaText: { color: colors.white, flexShrink: 1, fontSize: fs.secondary, fontWeight: '600' },
  ctaTextOff: { color: colors.textMuted },
  service: { alignItems: 'center', flexDirection: 'row', marginHorizontal: 16, marginTop: 12, paddingRight: 12 },
  serviceArt: { height: 78, width: '32%' },
  serviceText: { flex: 1, gap: 5, marginLeft: 12, marginRight: 4 },
  soon: { color: colors.textMuted, fontSize: fs.label, fontWeight: '600' },
  note: { alignItems: 'center', marginHorizontal: 20, marginTop: 22 },
  noteTitle: { color: colors.text, fontSize: fs.section, fontWeight: '700' },
  noteText: { color: colors.textSecondary, fontSize: fs.secondary, lineHeight: 17, marginTop: 4, textAlign: 'center' },
  noteRow: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 10 },
  noteRowText: { flexShrink: 1, marginTop: 0, textAlign: 'left' },
})
