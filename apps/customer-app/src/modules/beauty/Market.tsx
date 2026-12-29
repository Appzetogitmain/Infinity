import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { marketSchema } from '@shared/contracts/beauty'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { dateOf, percent, savingOf, showDay } from './model'
import { Button, Chip, Chips, Failed, Header, Icon, Label, Notice, Photo, Press, Sheet, SkeletonList, TextLink, Words, box, color, icons, text, useWide } from './parts'
import { useBeauty } from './store'

const tabs = [['products', 'Products'], ['courses', 'Courses'], ['plans', 'Packages']] as const
type Tab = (typeof tabs)[number][0]
/** One line of the list, the same for all three kinds. Without `button` it cannot be bought, and `none` says why. */
type Item = { id: string; salonId: string; name: string; description: string; image: string; price: string; facts: string[]; button: string; none: string }
const empty = {
  courses: 'No salon near you has a course now.',
  plans: 'No salon near you has a package now.',
  products: 'No salon near you sells products now.',
} as const

/** What all salons near the customer sell. It is bought on the page of the salon, where it is also collected. */
export function MarketPage({ isInFront }: { isInFront: boolean }) {
  const { back, open, user } = useBeauty()
  const { place } = user
  const path = `/beauty/market${place ? `?latitude=${place.latitude}&longitude=${place.longitude}` : ''}`
  const load = useCallback(() => api(path, marketSchema), [path])
  const { data, error, reload } = useLoad(load, isInFront ? 60_000 : 0, path)
  // A smaller photo leaves more room for the words on a small phone.
  const side = Math.min(84, Math.round(useWide() * 0.2))
  const [picked, setTab] = useState<Tab>()
  const [reading, setReading] = useState<Item>()
  const [today] = useState(() => dateOf(Date.now()))
  const tab = picked ?? tabs.find(([id]) => data?.[id].length)?.[0] ?? 'products'

  const salonOf = (id: string) => data!.salons.find((salon) => salon.id === id)!
  const items: Item[] = !data
    ? []
    : tab === 'products'
      ? data.products.map((product) => ({
          ...product, button: product.stock ? 'Buy' : '', facts: [[product.brand, product.size].filter(Boolean).join(', ')], none: 'Sold out', price: rupees(product.pricePaise),
        }))
      : tab === 'courses'
        ? data.courses.map((course) => ({
            ...course,
            button: course.seatsLeft > 0 && course.startDate > today ? 'Join' : '',
            facts: [`${showDay(course.startDate, today)} to ${showDay(course.endDate, today)}`, course.timing, course.seatsLeft ? `${course.seatsLeft} of ${course.seats} seats left` : '', course.certificate && `Certificate: ${course.certificate}`],
            none: course.seatsLeft ? 'Started' : 'Full',
            price: course.pricePaise ? rupees(course.pricePaise) : 'Free',
          }))
        : data.plans.map((plan) => ({
            ...plan,
            button: 'Buy',
            facts: [
              plan.sessions.map(({ count, name }) => `${count} × ${name}`).join(', '),
              plan.discountBps > 0 ? `${percent(plan.discountBps)} off all other services` : '',
              savingOf(plan) > 0 ? `You save ${rupees(savingOf(plan))}` : '',
              `Use it within ${plan.validDays} days`,
            ],
            none: '',
            price: rupees(plan.pricePaise),
          }))
  const buy = ({ id, salonId }: Item) => {
    setReading(undefined)
    open({ name: 'shop', pick: id, salon: salonOf(salonId), tab })
  }
  const from = (id: string) => {
    const { name, area, distanceKm } = salonOf(id)
    return (
      <View style={styles.from}>
        <Icon size={12} source={icons.store} tint={color.sub} />
        <Words style={styles.fromText}>{[name, distanceKm === null ? area : `${distanceKm} km`].filter(Boolean).join(', ')}</Words>
      </View>
    )
  }

  return (
    <>
      <Header onBack={back} title="Shop" />
      <ScrollView contentContainerStyle={box.content}>
        <Chips>{tabs.map(([id, label]) => <Chip key={id} label={label} on={id === tab} onPress={() => setTab(id)} />)}</Chips>
        {!data ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[110, 110, 110, 110]} />
        ) : !items.length ? (
          <Notice body="Look again later, or change your place on the first page." icon={icons.bag} title={empty[tab]} />
        ) : (
          <View style={styles.list}>
            {items.map((item, i) => (
              <View key={item.id} style={i > 0 && styles.line}>
                <Press accessibilityHint="Shows the full description" accessibilityLabel={`${item.name}, ${item.price}`} onPress={() => setReading(item)} style={styles.row}>
                  <Photo icon={icons.bag} style={[styles.photo, { height: side, width: side }]} uri={item.image} />
                  <View style={styles.words}>
                    <Words style={text.strong}>{item.name}</Words>
                    {item.facts[0] ? <Words style={text.small}>{item.facts[0]}</Words> : null}
                    {item.description ? <Text maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.about}>{item.description}</Text> : null}
                    {from(item.salonId)}
                    <View style={styles.end}><Label style={styles.price}>{item.price}</Label></View>
                  </View>
                </Press>
                {item.button ? (
                  <Press accessibilityLabel={`${item.button} ${item.name}`} hitSlop={6} onPress={() => buy(item)} style={[styles.buy, styles.corner]}><Label style={styles.buyText}>{item.button}</Label></Press>
                ) : (
                  <Label style={[text.small, styles.corner, styles.none]}>{item.none}</Label>
                )}
              </View>
            ))}
          </View>
        )}
        <TextLink label="What I bought before" onPress={() => open({ name: 'purchases' })} />
      </ScrollView>
      {reading && (
        <Sheet
          onClose={() => setReading(undefined)}
          title={reading.name}
          {...(reading.button ? { footer: <Button label={`${reading.button} for ${reading.price}`} onPress={() => buy(reading)} /> } : {})}
        >
          {reading.image ? <Photo icon={icons.bag} style={styles.big} uri={reading.image} /> : null}
          <View style={styles.words}>
            {reading.facts.map((fact) => (fact ? <Words key={fact} style={text.small}>{fact}</Words> : null))}
            {from(reading.salonId)}
          </View>
          {reading.description ? <Words>{reading.description}</Words> : null}
          {!reading.button && <Words style={text.strong}>{reading.none}</Words>}
        </Sheet>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  list: { backgroundColor: color.white, borderRadius: 18, boxShadow: '0px 3px 10px #12152B12', paddingHorizontal: 12 },
  line: { borderTopColor: color.line, borderTopWidth: 1 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12 },
  photo: { alignItems: 'center', backgroundColor: color.field, borderRadius: 12, justifyContent: 'center' },
  words: { flex: 1, gap: 3 },
  about: { color: color.text, fontSize: 13, lineHeight: 18 },
  from: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  fromText: { color: color.sub, flexShrink: 1, fontSize: 12, lineHeight: 16 },
  // The button stands on the right of the price.
  end: { height: 30, justifyContent: 'center', marginRight: 78, marginTop: 'auto' },
  price: { color: color.text, fontSize: 15.5, fontWeight: '700' },
  buy: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 9, height: 30, justifyContent: 'center', minWidth: 60, paddingHorizontal: 12 },
  buyText: { color: color.white, fontSize: 13, fontWeight: '700' },
  corner: { bottom: 12, position: 'absolute', right: 0 },
  none: { lineHeight: 30 },
  big: { alignItems: 'center', aspectRatio: 1.9, backgroundColor: color.field, borderRadius: 14, justifyContent: 'center', width: '100%' },
})
