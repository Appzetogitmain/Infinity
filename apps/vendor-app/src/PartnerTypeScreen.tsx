/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native'
import { ArrowRight, Check, ShieldCheck, ShoppingBasket, UtensilsCrossed, Wrench } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { partnerModules } from './partners'
import type { PartnerType } from './partners'
import { colors, fs, headerColors } from './theme'

export type { PartnerType }

/** One app for every kind of vendor. A kind can be chosen once its module is listed in `partners.tsx`. */
export const partnerTypes = [
  { id: 'restaurant', name: 'Restaurant Partner', points: ['Sell delicious food', 'Manage orders'], Icon: UtensilsCrossed, art: require('./assets/restaurant.webp') },
  { id: 'seller', name: 'Grocery Partner', points: ['Sell daily needs', 'Fresh vegetables'], Icon: ShoppingBasket, art: require('./assets/grocery.webp') },
  { id: 'service', name: 'Service Partner', points: ['Home services', 'AC repair, cleaning'], Icon: Wrench, art: require('./assets/service.webp') },
] as const

/** The first screen: what the vendor does. */
export function PartnerTypeScreen({ onChoose }: { onChoose: (type: PartnerType) => void }) {
  const { top, bottom } = useSafeAreaInsets()
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={styles.hero}>
          <Image source={require('./assets/hero.webp')} style={styles.heroImage} />
          <View style={styles.shade} />
          <View style={[styles.heroText, { paddingTop: top + 24 }]}>
            <Text style={styles.title}>Join as a Partner</Text>
            <Text style={styles.subtitle}>Choose what you run. Already registered? Pick the same type and sign in with your number.</Text>
          </View>
        </View>
        {partnerTypes.map(({ id, name, points, Icon, art }) => {
          const isReady = Boolean(partnerModules[id])
          return (
          <Pressable
            accessibilityLabel={isReady ? name : `${name}, coming soon`}
            accessibilityRole="button"
            disabled={!isReady}
            key={id}
            onPress={() => onChoose(id)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <View style={styles.art}>
              <Image source={art} style={styles.fill} />
              <View style={styles.badge}>
                <Icon color={colors.white} size={15} />
              </View>
            </View>
            <View style={styles.body}>
              <Text style={styles.name}>{name}</Text>
              {points.map((point) => (
                <View key={point} style={styles.point}>
                  <Check color={colors.primary} size={12} strokeWidth={3} />
                  <Text style={styles.pointText}>{point}</Text>
                </View>
              ))}
              <View style={[styles.cta, !isReady && styles.ctaOff]}>
                <Text style={[styles.ctaText, !isReady && styles.ctaTextOff]}>{isReady ? 'Continue' : 'Coming soon'}</Text>
                {isReady && <ArrowRight color={colors.white} size={14} />}
              </View>
            </View>
          </Pressable>
          )
        })}
        <View style={styles.note}>
          <ShieldCheck color={colors.primary} size={16} />
          <Text style={styles.noteText}>Every application is checked by our team before your account goes live.</Text>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, flex: 1 },
  fill: { height: '100%', width: '100%' },
  hero: { backgroundColor: headerColors[0], borderBottomLeftRadius: 28, borderBottomRightRadius: 28, marginBottom: 14, minHeight: 230, overflow: 'hidden' },
  heroImage: { height: '100%', position: 'absolute', width: '100%' },
  shade: { backgroundColor: 'rgba(6, 44, 43, 0.72)', inset: 0, position: 'absolute' },
  heroText: { gap: 8, padding: 20 },
  title: { color: colors.white, fontSize: 26, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.9)', fontSize: fs.body, lineHeight: 19 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    boxShadow: '0px 6px 14px rgba(0,0,0,0.08)',
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 6,
  },
  pressed: { opacity: 0.6 },
  art: { borderRadius: 17, height: 124, overflow: 'hidden', width: '38%' },
  badge: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 14, height: 28, justifyContent: 'center', left: 8, position: 'absolute', top: 8, width: 28 },
  body: { flex: 1, gap: 4, paddingHorizontal: 12, paddingVertical: 6 },
  name: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  point: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  pointText: { color: colors.textSecondary, fontSize: fs.label },
  cta: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 16, flexDirection: 'row', gap: 6, height: 32, justifyContent: 'center', marginTop: 'auto' },
  ctaOff: { backgroundColor: colors.surfaceLight },
  ctaText: { color: colors.white, fontSize: fs.secondary, fontWeight: '600' },
  ctaTextOff: { color: colors.textMuted },
  note: { alignItems: 'center', flexDirection: 'row', gap: 8, margin: 20 },
  noteText: { color: colors.textSecondary, flex: 1, fontSize: fs.label },
})
