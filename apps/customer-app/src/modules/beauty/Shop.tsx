import { useCallback, useRef, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'
import { buySchema, saleSchema, shopSchema } from '@shared/contracts/beauty'
import type { SalonDto } from '@shared/contracts/beauty'
import type { z } from 'zod'
import { api } from '../../api'
import { newId, rupees } from '../../kit/format'
import { AddMoney } from '../../AddMoney'
import { allowedWay, fetchWallet, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { CouponCard, couponOn, useCouponState } from './Coupon'
import { dateOf, kmBetween, percent, savingOf, showDay } from './model'
import { BillCard, Button, Chip, Chips, Failed, Footer, Header, Label, Notice, Option, Photo, Press, SkeletonList, Stepper, TextLink, Words, box, color, icons, text, themed, useWide } from './parts'
import { payFirstTime } from './pay'
import { useAction, useBeauty } from './store'

const tabs = [['plans', 'Packages'], ['products', 'Products'], ['courses', 'Courses']] as const
type Tab = (typeof tabs)[number][0]
/** Of each kind of order, not only what all of them share. */
type WithoutSalon<T> = T extends unknown ? Omit<T, 'salonId'> : never

/** Packages, memberships, products and courses of one salon. `pick` is the one the customer already chose. */
export function ShopPage({ salon, start, pick }: { salon: Pick<SalonDto, 'id' | 'name'>; start?: Tab | undefined; pick?: string | undefined }) {
  const { back, book, open, reset, user } = useBeauty()
  const { busy, error, run } = useAction()
  const load = useCallback(() => api(`/beauty/salons/${salon.id}/shop`, shopSchema), [salon.id])
  const { data: shop, error: problem, reload } = useLoad(load, 0, `beauty-shop-${salon.id}`)
  const [picked, setTab] = useState(start)
  const [chosenId, setChosen] = useState(pick ?? '')
  const [cart, setCart] = useState<Record<string, number>>(pick && start === 'products' ? { [pick]: 1 } : {})
  const modes = usePaymentModes()
  const [chosen, setPayBy] = useState<'online' | 'salon' | 'wallet'>('salon')
  // Paying at the salon or at the door is cash.
  const isOn = (way: 'online' | 'salon' | 'wallet') => modes[way === 'salon' ? 'cash' : way]
  const payBy = allowedWay(chosen, ['salon', 'online', 'wallet'] as const, isOn)
  const couponState = useCouponState()
  const [adding, setAdding] = useState(false)
  const wallet = useLoad(fetchWallet)
  const balance = wallet.data?.balancePaise
  const [wantsHome, setHome] = useState(true)
  const insets = useSafeAreaInsets()
  const side = Math.min(84, Math.round(useWide() * 0.2))
  const [today] = useState(() => dateOf(Date.now()))
  /** The same order sent again has the same key, so it is never bought twice. */
  const sent = useRef({ body: '', key: '' })

  if (!shop) {
    return (
      <>
        <Header onBack={back} title="Shop" />
        {problem ? <Failed error={problem} onRetry={() => void reload()} /> : <SkeletonList heights={[120, 120, 120]} />}
      </>
    )
  }
  const filled = tabs.filter(([id]) => shop[id].length > 0)
  const tab = picked ?? filled[0]?.[0]
  const lines = shop.products.flatMap(({ id, pricePaise }) => (cart[id] ? [{ paise: pricePaise * cart[id], productId: id, quantity: cart[id] }] : []))
  const { delivery } = shop
  const address = book?.address
  const isFar = delivery && address ? kmBetween(delivery.location, address.location) > delivery.radiusKm : false
  const isHome = delivery !== null && wantsHome
  const goodsPaise = lines.reduce((sum, { paise }) => sum + paise, 0)
  const coupon = couponOn(couponState, goodsPaise)
  const cartPaise = goodsPaise - coupon.discountPaise + (isHome ? delivery.feePaise : 0)

  const buy = async (order: WithoutSalon<z.input<typeof buySchema>>) => {
    const worked = await run(async () => {
      const body = buySchema.parse({ ...order, salonId: salon.id })
      const asText = JSON.stringify(body)
      if (sent.current.body !== asText) sent.current = { body: asText, key: newId() }
      const sale = await api('/beauty/sales', saleSchema, { body, headers: { 'Idempotency-Key': sent.current.key }, method: 'POST' })
      // It is kept for some minutes. A payment that is not finished can be tried again on the next page.
      // Packages and courses have no choice of their own: only a product order can pick the wallet.
      const way = payBy === 'wallet' && order.kind === 'product' ? 'wallet' : 'online'
      const problem = sale.status === 'awaiting_payment' ? await payFirstTime('sales', sale.id, user.phone, way) : undefined
      reset({ id: sale.id, name: 'purchase', problem })
    })
    if (!worked) await reload() // the price, stock or seats may have changed
  }

  return (
    <>
      <Header onBack={back} title="Shop" />
      <ScrollView contentContainerStyle={box.content}>
        <Words style={text.title}>{salon.name}</Words>
        {filled.length > 1 && <Chips>{filled.map(([id, label]) => <Chip key={id} label={label} on={id === tab} onPress={() => setTab(id)} />)}</Chips>}
        {!filled.length && <Notice body="This salon has no packages, products or courses now." icon={icons.store} title="Nothing here yet" />}
        {tab !== 'products' && error !== '' && <Words style={text.error}>{error}</Words>}

        {tab === 'plans' && shop.plans.map((plan) => (
          <View key={plan.id} style={box.card}>
            {plan.image ? <Photo icon={icons.store} style={styles.wide} uri={plan.image} /> : null}
            <View style={box.between}>
              <Words style={[text.strong, styles.shrink]}>{plan.name}</Words>
              <Words style={text.strong}>{rupees(plan.pricePaise)}</Words>
            </View>
            <Words style={text.small}>{plan.kind === 'membership' ? 'Membership' : 'Package'} · {plan.validDays} days from today{savingOf(plan) ? ` · you save ${rupees(savingOf(plan))}` : ''}</Words>
            <Story>{plan.description}</Story>
            {plan.sessions.map((session) => <Words key={`${session.serviceId} ${session.optionId}`}>{session.count} × {session.name} ({session.option})</Words>)}
            {plan.discountBps > 0 && <Words style={styles.good}>{percent(plan.discountBps)} off all other services</Words>}
            {chosenId === plan.id ? (
              <>
                <Words style={text.small}>Paid online now. If you cancel before the last day, you get back the visits you did not use. After the last day nothing is paid back.</Words>
                <Button busy={busy} label={`Buy · ${rupees(plan.pricePaise)}`} onPress={() => void buy({ expectedTotalPaise: plan.pricePaise, kind: 'plan', planId: plan.id })} />
              </>
            ) : (
              <TextLink label="Buy this" onPress={() => setChosen(plan.id)} />
            )}
          </View>
        ))}

        {tab === 'products' && shop.products.map((product) => {
          const quantity = cart[product.id] ?? 0
          const step = (by: number) => setCart({ ...cart, [product.id]: Math.min(product.stock, 20, Math.max(0, quantity + by)) })
          return (
            <View key={product.id} style={[box.card, styles.product]}>
              <Photo icon={icons.bag} style={[styles.photo, { height: side, width: side }]} uri={product.image} />
              <View style={styles.words}>
                <Words style={text.strong}>{product.name}</Words>
                {product.brand || product.size ? <Words style={text.small}>{[product.brand, product.size].filter(Boolean).join(', ')}</Words> : null}
                <Story>{product.description}</Story>
                <View style={[box.between, styles.end]}>
                  <Words style={styles.price}>{rupees(product.pricePaise)}</Words>
                  {quantity ? (
                    <Stepper name={product.name} onStep={step} quantity={quantity} />
                  ) : product.stock ? (
                    <Press accessibilityLabel={`Add ${product.name}`} hitSlop={6} onPress={() => step(1)} style={styles.add}><Label style={styles.addText}>Add</Label></Press>
                  ) : (
                    <Words style={text.small}>Sold out</Words>
                  )}
                </View>
              </View>
            </View>
          )
        })}
        {tab === 'products' && lines.length > 0 && (
          <>
            {delivery && (
              <View accessibilityRole="radiogroup" style={box.card}>
                <Words style={text.strong}>How do you want to get it?</Words>
                <Option label="Deliver to my home" on={isHome} onPress={() => setHome(true)} price={delivery.feePaise ? `+ ${rupees(delivery.feePaise)}` : 'Free'} role="radio" />
                <Option label="I collect it at the salon" on={!isHome} onPress={() => setHome(false)} role="radio" />
                {isHome && (
                  <>
                    <Words>{address ? [address.line, address.landmark, address.city].filter(Boolean).join(', ') : 'Where should it be delivered?'}</Words>
                    {isFar && <Words style={text.error}>This address is too far. Home delivery is possible up to {delivery.radiusKm} km from the salon.</Words>}
                    <TextLink label={address ? 'Change the address' : 'Add your address'} onPress={() => open({ name: 'addresses' })} />
                </>
              )}
            </View>
          )}
          <CouponCard amountPaise={goodsPaise} coupon={coupon} salonId={salon.id} usedFor="product" />
          <View accessibilityRole="radiogroup" style={box.card}>
            <Words style={text.strong}>{isHome ? 'How do you want to pay?' : 'Collect it at the salon. How do you want to pay?'}</Words>
            {modes.cash && <Option label={isHome ? 'Cash when it is delivered' : 'When I collect it'} on={payBy === 'salon'} onPress={() => setPayBy('salon')} role="radio" />}
            {modes.online && <Option label="Online now" on={payBy === 'online'} onPress={() => setPayBy('online')} role="radio" />}
            {modes.wallet && (
              <Option
                label={balance === undefined ? 'From my wallet' : `From my wallet (${rupees(balance)})`}
                on={payBy === 'wallet'}
                onPress={() => setPayBy('wallet')}
                role="radio"
              />
            )}
            {payBy === 'wallet' && balance !== undefined && balance < cartPaise && (
              <>
                <Words style={text.small}>Not enough money in your wallet.</Words>
                <TextLink label="Add money" onPress={() => setAdding(true)} />
              </>
            )}
          </View>
          {cartPaise !== goodsPaise && <BillCard lines={[['Products', goodsPaise], ['Coupon', -coupon.discountPaise], ['Delivery', isHome ? delivery.feePaise : 0]]} total="Total" totalPaise={cartPaise} />}
          </>
        )}

        {tab === 'courses' && shop.courses.map((course) => (
          <View key={course.id} style={box.card}>
            {course.image ? <Photo icon={icons.store} style={styles.wide} uri={course.image} /> : null}
            <View style={box.between}>
              <Words style={[text.strong, styles.shrink]}>{course.name}</Words>
              <Words style={text.strong}>{course.pricePaise ? rupees(course.pricePaise) : 'Free'}</Words>
            </View>
            <Words>{showDay(course.startDate, today)} – {showDay(course.endDate, today)}{course.timing ? ` · ${course.timing}` : ''}</Words>
            <Story>{course.description}</Story>
            {course.certificate ? <Words>Certificate: {course.certificate}</Words> : null}
            <Words style={text.small}>{course.seatsLeft ? `${course.seatsLeft} of ${course.seats} seats left` : 'This course is full.'}</Words>
            {course.seatsLeft > 0 && course.startDate > today && (chosenId === course.id ? (
              <>
                {course.pricePaise > 0 && <Words style={text.small}>Full price back until {course.freeCancelDays ? `${course.freeCancelDays} days before the start` : 'the start'}.</Words>}
                <Button busy={busy} label={course.pricePaise ? `Book my seat · ${rupees(course.pricePaise)}` : 'Book my seat'} onPress={() => void buy({ courseId: course.id, expectedTotalPaise: course.pricePaise, kind: 'course' })} />
              </>
            ) : (
              <TextLink label="Join this course" onPress={() => setChosen(course.id)} />
            ))}
          </View>
        ))}
        <TextLink label="What I bought before" onPress={() => open({ name: 'purchases' })} />
      </ScrollView>
      {tab === 'products' && lines.length > 0 && (
        // The bar below already keeps free the room at the bottom of the phone.
        <SafeAreaInsetsContext value={{ ...insets, bottom: 0 }}>
          <Footer problem={error}>
            <Button
              busy={busy}
              disabled={!isOn(payBy) || (isHome && (!address || isFar)) || (payBy === 'wallet' && balance !== undefined && balance < cartPaise)}
              label={`${payBy === 'salon' ? 'Order' : 'Pay'} · ${rupees(cartPaise)}`}
              onPress={() => void buy({ address: isHome && address ? address : null, couponCode: coupon.code, expectedTotalPaise: cartPaise, kind: 'product', lines: lines.map(({ productId, quantity }) => ({ productId, quantity })), payBy: payBy === 'wallet' ? 'online' : payBy })}
            />
          </Footer>
        </SafeAreaInsetsContext>
      )}
      {adding && <AddMoney onAdded={wallet.reload} onClose={() => setAdding(false)} />}
    </>
  )
}

/** The words of the salon: two lines, and all of them after a tap. */
function Story({ children }: { children: string }) {
  const [isOpen, setOpen] = useState(false)
  if (!children) return null
  const isLong = children.length > 90
  return (
    <View>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={isOpen || !isLong ? undefined : 2} style={styles.story}>{children}</Text>
      {isLong && <TextLink label={isOpen ? 'Show less' : 'Read more'} onPress={() => setOpen(!isOpen)} />}
    </View>
  )
}

const styles = themed(() => ({
  good: { color: color.success },
  photo: { alignItems: 'center', backgroundColor: color.field, borderRadius: 12, justifyContent: 'center' },
  product: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  words: { flex: 1, gap: 4 },
  end: { marginTop: 4, minHeight: 36 },
  price: { color: color.text, fontSize: 15.5, fontWeight: '700' },
  add: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 10, height: 36, justifyContent: 'center', minWidth: 72, paddingHorizontal: 14 },
  addText: { color: color.white, fontSize: 14, fontWeight: '700' },
  shrink: { flexShrink: 1 },
  story: { color: color.text, fontSize: 13, lineHeight: 18 },
  wide: { alignItems: 'center', aspectRatio: 2.4, backgroundColor: color.field, borderRadius: 14, justifyContent: 'center', width: '100%' },
}))
