import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { marketSchema } from '@shared/contracts/beauty'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { dateOf, percent, savingOf, showDay } from './model'
import { Chip, Chips, Failed, Header, Icon, Label, Notice, Photo, Press, SkeletonList, TextLink, Words, box, color, icons, text } from './parts'
import { useBeauty } from './store'

const tabs = [['products', 'Products'], ['courses', 'Courses'], ['plans', 'Packages']] as const
type Tab = (typeof tabs)[number][0]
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
  const [picked, setTab] = useState<Tab>()
  const [today] = useState(() => dateOf(Date.now()))
  const tab = picked ?? tabs.find(([id]) => data?.[id].length)?.[0] ?? 'products'

  const salonOf = (id: string) => data!.salons.find((salon) => salon.id === id)!
  const show = (salonId: string, pick?: string) => open({ name: 'shop', salon: salonOf(salonId), tab, ...(pick ? { pick } : {}) })
  const from = (id: string) => {
    const { name, area, distanceKm } = salonOf(id)
    return (
      <View style={styles.from}>
        <Icon size={12} source={icons.store} tint={color.sub} />
        <Label adjustsFontSizeToFit={false} style={styles.fromText}>{name}, {distanceKm === null ? area : `${distanceKm} km`}</Label>
      </View>
    )
  }

  return (
    <>
      <Header onBack={back} title="Shop" />
      <ScrollView contentContainerStyle={box.content}>
        <Chips>{tabs.map(([id, label]) => <Chip key={id} label={label} on={id === tab} onPress={() => setTab(id)} />)}</Chips>
        {!data ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[210, 210, 210]} />
        ) : !data[tab].length ? (
          <Notice body="Look again later, or change your place on the first page." icon={icons.bag} title={empty[tab]} />
        ) : tab === 'products' ? (
          <View style={styles.grid}>
            {data.products.map((product) => (
              <Press accessibilityLabel={`${product.name}, ${rupees(product.pricePaise)}`} key={product.id} onPress={() => show(product.salonId, product.stock ? product.id : undefined)} style={styles.tile}>
                <Photo icon={icons.bag} style={styles.square} uri={product.image} />
                <View style={styles.words}>
                  <Words style={text.strong}>{product.name}</Words>
                  {product.brand || product.size ? <Label style={text.small}>{[product.brand, product.size].filter(Boolean).join(', ')}</Label> : null}
                  {from(product.salonId)}
                  <View style={styles.end}>
                    <Label style={styles.price}>{rupees(product.pricePaise)}</Label>
                    {product.stock ? <View style={styles.buy}><Label style={styles.buyText}>Buy</Label></View> : <Label style={text.small}>Sold out</Label>}
                  </View>
                </View>
              </Press>
            ))}
          </View>
        ) : tab === 'courses' ? (
          data.courses.map((course) => (
            <Wide
              button={course.seatsLeft > 0 && course.startDate > today ? 'Join' : ''}
              from={from(course.salonId)}
              image={course.image}
              key={course.id}
              name={course.name}
              notes={[`${showDay(course.startDate, today)} to ${showDay(course.endDate, today)}`, course.timing, course.seatsLeft ? `${course.seatsLeft} of ${course.seats} seats left` : 'This course is full']}
              onPress={() => show(course.salonId, course.id)}
              price={course.pricePaise ? rupees(course.pricePaise) : 'Free'}
            />
          ))
        ) : (
          data.plans.map((plan) => (
            <Wide
              button="Buy"
              from={from(plan.salonId)}
              image={plan.image}
              key={plan.id}
              name={plan.name}
              notes={[
                plan.sessions.map(({ count, name }) => `${count} × ${name}`).join(', '),
                plan.discountBps > 0 && `${percent(plan.discountBps)} off all other services`,
                savingOf(plan) > 0 && `You save ${rupees(savingOf(plan))}`,
              ]}
              onPress={() => show(plan.salonId, plan.id)}
              price={rupees(plan.pricePaise)}
            />
          ))
        )}
        <TextLink label="What I bought before" onPress={() => open({ name: 'purchases' })} />
      </ScrollView>
    </>
  )
}

/** A course or a package, over the whole width. */
function Wide({ image, name, notes, from, price, button, onPress }: { image: string; name: string; notes: (string | false)[]; from: ReactNode; price: string; button: string; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${name}, ${price}`} onPress={onPress} style={styles.wide}>
      {image ? <Photo icon={icons.store} style={styles.picture} uri={image} /> : null}
      <View style={styles.words}>
        <Words style={text.title}>{name}</Words>
        {notes.map((note) => (note ? <Words key={note} style={text.small}>{note}</Words> : null))}
        {from}
        <View style={styles.end}>
          <Label style={styles.price}>{price}</Label>
          {button !== '' && <View style={styles.buy}><Label style={styles.buyText}>{button}</Label></View>}
        </View>
      </View>
    </Press>
  )
}

const card = { backgroundColor: color.white, borderRadius: 18, boxShadow: '0px 3px 10px #12152B12' } as const
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 11 },
  tile: { ...card, width: '48.4%' },
  square: { alignItems: 'center', aspectRatio: 1.15, backgroundColor: color.field, borderRadius: 18, justifyContent: 'center', width: '100%' },
  wide: card,
  picture: { alignItems: 'center', aspectRatio: 2.4, backgroundColor: color.field, borderRadius: 18, justifyContent: 'center', width: '100%' },
  words: { flex: 1, gap: 4, padding: 12 },
  from: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  fromText: { color: color.sub, flexShrink: 1, fontSize: 12 },
  end: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 'auto', minHeight: 40, paddingTop: 6 },
  price: { color: color.text, fontSize: 16, fontWeight: '700' },
  buy: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 10, height: 34, justifyContent: 'center', minWidth: 62, paddingHorizontal: 14 },
  buyText: { color: color.white, fontSize: 13.5, fontWeight: '700' },
})
