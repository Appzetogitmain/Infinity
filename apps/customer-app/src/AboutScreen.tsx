/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ReactNode } from 'react'
import { Animated, Image, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { useBrandLogo } from './brand'
import { planets } from './LoginHero'
import { RevealScreen, rise } from './RevealScreen'
import { services } from './ServiceCard'
import { Icon, Label, Text, color, themed, tone } from './ui'

const steps = [
  ['Choose', 'Search or pick the service you need.'],
  ['Book', 'See the price, then book now or for later.'],
  ['Track', 'Follow your booking and pay in one place.'],
] as const

const promises = [
  {
    icon: require('./images/shield.png'),
    title: 'Checked partners',
    text: 'We check the documents of partners before they join.',
  },
  {
    icon: require('./images/coupon.png'),
    title: 'Clear prices',
    text: 'You see the price and the charges before you confirm.',
  },
  {
    icon: require('./images/help.png'),
    title: 'Support in one place',
    text: 'One team helps you with every service.',
  },
]

/** The words follow the client's scope of work. */
export function AboutScreen({
  from,
  onClose,
}: {
  from: { x: number; y: number }
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const uploaded = useBrandLogo()

  return (
    <RevealScreen from={from} onClose={onClose} title="About Infinity">
      {(during) => (
        <Animated.View style={[styles.fill, rise(during, 0.45)]}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.card, styles.hero]}>
              <View style={styles.logo}>
                <Image resizeMode="contain" source={uploaded ? { uri: uploaded } : require('./images/infinity.png')} style={styles.logoImage} />
              </View>
              <Label style={styles.name}>Infinity</Label>
              <Label style={styles.tagline}>All services. All India. One platform.</Label>
              <Text style={styles.intro}>
                Infinity connects customers, businesses, professionals and delivery partners across
                India. Find a service, order products, book an appointment, pay and track everything
                in a single app.
              </Text>
            </View>

            <View style={styles.card}>
              <Title>One app, {services.length} services</Title>
              <View style={styles.services}>
                {services.map(([id, title], i) => (
                  <View accessible key={id} style={styles.service}>
                    <Image source={planets[i]} style={styles.serviceIcon} />
                    <Label style={styles.serviceName}>{title}</Label>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.card}>
              <Title>How it works</Title>
              {steps.map(([title, text], i) => (
                <View key={title} style={styles.row}>
                  <View style={styles.step}>
                    <Label style={styles.stepText}>{i + 1}</Label>
                  </View>
                  <Words text={text} title={title} />
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Title>What you can expect</Title>
              {promises.map(({ icon, title, text }) => (
                <View key={title} style={styles.row}>
                  <View style={styles.promise}>
                    <Icon source={icon} size={20} tint={color.brand} />
                  </View>
                  <Words text={text} title={title} />
                </View>
              ))}
            </View>
          </ScrollView>
        </Animated.View>
      )}
    </RevealScreen>
  )
}

function Title({ children }: { children: ReactNode }) {
  return (
    <Label accessibilityRole="header" style={styles.title}>
      {children}
    </Label>
  )
}

function Words({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.fill}>
      <Label style={styles.rowTitle}>{title}</Label>
      <Text style={styles.rowText}>{text}</Text>
    </View>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  content: { gap: 14, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  card: {
    backgroundColor: color.white,
    borderRadius: 20,
    boxShadow: `0px 4px 14px ${tone('#04403A14')}`,
    padding: 16,
  },
  title: { color: '#00002B', fontSize: 16.5, fontWeight: '800' },

  hero: { alignItems: 'center', paddingVertical: 24 },
  logo: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 24,
    borderWidth: 1,
    boxShadow: `0px 8px 20px ${tone('#04403A1F')}`,
    height: 88,
    justifyContent: 'center',
    width: 88,
  },
  logoImage: { height: 64, width: 64 },
  name: { color: '#00002B', fontSize: 25, fontWeight: '800', marginTop: 14 },
  tagline: { color: color.brand, fontSize: 14, fontWeight: '700', marginTop: 2 },
  intro: {
    color: color.textMuted,
    fontSize: 14,
    lineHeight: 21.5,
    marginTop: 12,
    textAlign: 'center',
  },

  services: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, rowGap: 16 },
  service: { alignItems: 'center', gap: 6, paddingHorizontal: 3, width: '25%' },
  serviceIcon: { height: 40, width: 40 },
  serviceName: { color: '#00002B', fontSize: 11, fontWeight: '600' },

  row: { alignItems: 'center', flexDirection: 'row', gap: 14, marginTop: 14 },
  step: {
    alignItems: 'center',
    backgroundColor: color.brand,
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  stepText: { color: color.white, fontSize: 15, fontWeight: '800' },
  promise: {
    alignItems: 'center',
    backgroundColor: tone('#D9F5EC'),
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  rowTitle: { color: '#00002B', fontSize: 14.5, fontWeight: '700' },
  rowText: { color: color.textMuted, fontSize: 13.5, lineHeight: 19 },
}))
