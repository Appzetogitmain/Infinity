/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Animated, Image, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { taxiConfigSchema } from '@shared/contracts/mobility'
import { api } from './api'
import { rupees } from './kit/format'
import { useLoad } from './kit/useLoad'
import { t } from './language'
import { describeOffer } from './modules/food/model'
import { fetchOffers } from './modules/food/Restaurant'
import { RevealScreen, rise } from './RevealScreen'
import { services } from './ServiceCard'
import type { ModuleId } from './ServiceCard'
import { useShownServices } from './shownModules'
import { Button, Empty, Icon, Label, Text, art, color, themed, tone } from './ui'

type Offer = {
  module: ModuleId
  code: string
  text: string
  off?: string // such as 50%
  until?: string
}

/** The server lists the coupons of one restaurant and those of all. No restaurant has this id. */
const ALL_RESTAURANTS = '00000000-0000-0000-0000-000000000000'

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

// Only modules where a customer can use a code and the server lists them. Fitness has codes but no
// list for customers, and an order in Grocery takes no code yet.
const sources: (() => Promise<Offer[]>)[] = [
  async () =>
    (await fetchOffers(ALL_RESTAURANTS)).map((offer) => ({
      code: offer.code,
      module: 'food',
      off: offer.discountType === 'flat' ? rupees(offer.flatPaise) : `${offer.percentBps / 100}%`,
      text: describeOffer(offer),
      until: offer.endsAt ? day(offer.endsAt) : undefined,
    })),
  async () =>
    (await api('/mobility/config', taxiConfigSchema)).promos.map(({ code, description }) => ({
      code,
      module: 'mobility',
      text: description,
    })),
]

/** One module without an answer does not hide the offers of the others. */
async function fetchAll() {
  const answers = await Promise.allSettled(sources.map((load) => load()))
  const offers = answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []))
  const failed = answers.find((answer) => answer.status === 'rejected')
  if (failed && offers.length === 0) throw failed.reason
  return offers
}

/** The coupons a customer can use now, of all modules. */
export function OffersScreen({
  from,
  onClose,
  onModule,
}: {
  from: { x: number; y: number }
  onClose: () => void
  onModule: (id: ModuleId) => void
}) {
  const insets = useSafeAreaInsets()
  const shown = useShownServices()
  // Asks again while the page is open, so a change in the admin shows without opening it again.
  const { data, error, reload } = useLoad(fetchAll, 15_000, 'offers')
  const offers = data?.filter(({ module }) => shown.some(([id]) => id === module))

  return (
    <RevealScreen from={from} onClose={onClose} title="Coupons & offers">
      {(during) => (
        <Animated.View style={[styles.fill, rise(during, 0.45)]}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.hero}>
              <Image source={art.login} style={styles.cover} />
              <View style={styles.fill}>
                <Label style={styles.heroTitle}>Save on every order</Label>
                <Text style={styles.heroText}>Enter the code before you pay</Text>
              </View>
              <View style={styles.badge}>
                <Icon source={require('./images/coupon.png')} size={28} tint={color.white} />
              </View>
            </View>
            {offers?.map((offer) => (
              <Ticket key={`${offer.module} ${offer.code}`} offer={offer} onUse={() => onModule(offer.module)} />
            ))}
            {!offers && !error && [0, 1, 2].map((i) => <View key={i} style={styles.waiting} />)}
            {!offers && error && (
              <>
                <Empty icon={require('./images/wifi-off.png')} text={error} title="Could not load the offers" />
                <View style={styles.retry}>
                  <Button icon={require('./images/refresh.png')} label="Try again" onPress={() => void reload()} />
                </View>
              </>
            )}
            {offers?.length === 0 && (
              <Empty
                icon={require('./images/coupon.png')}
                text="Coupons and offers for you will show here"
                title="No offers yet"
              />
            )}
          </ScrollView>
        </Animated.View>
      )}
    </RevealScreen>
  )
}

/** A coupon with a coloured stub. Its colour is that of the module on the home page. */
function Ticket({ offer: { module, code, text, off, until }, onUse }: { offer: Offer; onUse: () => void }) {
  const [, title, , action, tint] = services.find(([id]) => id === module)!
  return (
    <View style={styles.ticket}>
      <View style={[styles.stub, { backgroundColor: tint }]}>
        {off ? (
          <>
            <Label style={styles.off}>{off}</Label>
            <Label style={styles.offText}>OFF</Label>
          </>
        ) : (
          <Icon source={require('./images/coupon.png')} size={32} tint={color.white} />
        )}
      </View>
      <View style={styles.body}>
        <Label style={[styles.module, { color: tint }]}>{title}</Label>
        <Text style={styles.text}>{text}</Text>
        {until && <Label style={styles.until}>{t('Valid until {day}', { day: until })}</Label>}
        <View style={styles.bottom}>
          <View style={[styles.code, { borderColor: tint }]}>
            <Label selectable style={styles.codeText}>
              {code}
            </Label>
          </View>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={onUse}
            style={({ pressed }) => [styles.use, { backgroundColor: tint }, pressed && styles.pressed]}
          >
            <Label style={styles.useText}>{action}</Label>
          </Pressable>
        </View>
      </View>
      <View style={[styles.notch, styles.notchTop]} />
      <View style={[styles.notch, styles.notchBottom]} />
    </View>
  )
}

const STUB = 92
const NOTCH = 16

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  content: { gap: 14, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  cover: { height: 'auto', inset: 0, position: 'absolute', width: 'auto' },
  hero: {
    alignItems: 'center',
    borderRadius: 20,
    flexDirection: 'row',
    gap: 12,
    minHeight: 104,
    overflow: 'hidden',
    padding: 20,
  },
  heroTitle: { color: color.white, fontSize: 21, fontWeight: '800' },
  heroText: { color: tone('#D3F5EB'), fontSize: 13.5, marginTop: 3 },
  badge: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF26',
    borderRadius: 27,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },

  ticket: {
    backgroundColor: color.white,
    borderRadius: 18,
    flexDirection: 'row',
    minHeight: 128,
    overflow: 'hidden',
  },
  stub: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, width: STUB },
  off: { color: color.white, fontSize: 25, fontWeight: '800' },
  offText: { color: color.white, fontSize: 13, fontWeight: '700', letterSpacing: 1.5 },
  notch: {
    backgroundColor: color.page,
    borderRadius: NOTCH / 2,
    height: NOTCH,
    left: STUB - NOTCH / 2,
    position: 'absolute',
    width: NOTCH,
  },
  notchTop: { top: -NOTCH / 2 },
  notchBottom: { bottom: -NOTCH / 2 },
  body: { flex: 1, padding: 14, paddingLeft: 16 },
  module: { fontSize: 12.5, fontWeight: '700' },
  text: { color: '#00002B', fontSize: 14.5, fontWeight: '600', lineHeight: 20, marginTop: 2 },
  until: { color: color.textMuted, fontSize: 12, marginTop: 3 },
  bottom: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap', // a long code gets its own line
    gap: 10,
    justifyContent: 'space-between',
    marginTop: 'auto',
    paddingTop: 10,
  },
  code: {
    borderRadius: 9,
    borderStyle: 'dashed',
    borderWidth: 1.2,
    height: 32,
    justifyContent: 'center',
    maxWidth: '100%',
    paddingHorizontal: 10,
  },
  codeText: { color: '#00002B', fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  use: { borderRadius: 16, height: 32, justifyContent: 'center', paddingHorizontal: 14 },
  useText: { color: color.white, fontSize: 12.5, fontWeight: '700' },

  waiting: { backgroundColor: color.field, borderRadius: 18, height: 128 },
  retry: { alignSelf: 'center', width: 200 },
}))
