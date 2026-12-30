import { useCallback, useState } from 'react'
import { Linking, RefreshControl, ScrollView, View } from 'react-native'
import { saleSchema } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { payFromBalance, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { gap } from './layout'
import { payOnline } from './pay'
import { dateOf, describeSale, isSaleOpen, percent, saleCancelNote, showDay, showTime } from './model'
import { BillCard, Button, CancelSheet, Failed, Header, IconButton, Loading, Notice, Press, SkeletonList, TextLink, Words, box, color, icons, text, themed } from './parts'
import { useAction, useBeauty } from './store'

const listSchema = z.array(saleSchema)
const fetchSales = () => api('/beauty/sales', listSchema)
const kindNames = { course: 'Course', plan: 'Package', product: 'Products' } as const

/** Packages, products and courses that the customer bought. */
export function PurchasesPage({ isInFront }: { isInFront: boolean }) {
  const { back, open } = useBeauty()
  const { data, error, reload } = useLoad(fetchSales, isInFront ? 30_000 : 0, 'beauty-sales')
  return (
    <>
      <Header onBack={back} title="My purchases" />
      <ScrollView contentContainerStyle={box.content}>
        {!data ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[100, 100, 100]} />
        ) : data.length ? (
          [...data.filter(isSaleOpen), ...data.filter((sale) => !isSaleOpen(sale))].map((sale) => (
            <Press key={sale.id} onPress={() => open({ id: sale.id, name: 'purchase' })} style={box.card}>
              <Words style={text.strong}>{sale.name}</Words>
              <Words>{kindNames[sale.kind]} · {sale.salon.name}</Words>
              <Words style={styles.status}>{describeSale(sale)} · {rupees(sale.totalPaise)}</Words>
            </Press>
          ))
        ) : (
          <Notice body="Open a salon to see its packages, products and courses." icon={icons.bag} title="Nothing bought yet" />
        )}
      </ScrollView>
    </>
  )
}

const reasons = ['My plans changed', 'I bought the wrong one', 'I do not need it any more', 'Other'] as const

export function PurchasePage({ id, isInFront, problem }: { id: string; isInFront: boolean; problem?: string | undefined }) {
  const { back, open, user } = useBeauty()
  const path = `/beauty/sales/${id}`
  const load = useCallback(() => api(path, saleSchema), [path])
  const { data: sale, error, reload } = useLoad(load, isInFront ? 10_000 : 0)
  const action = useAction(problem)
  const modes = usePaymentModes()
  const [isCancelling, setCancelling] = useState(false)
  const [today] = useState(() => dateOf(Date.now()))

  if (!sale) {
    return (
      <>
        <Header onBack={back} title="Your order" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const pay = (how: () => Promise<unknown>) =>
    void action.run(async () => {
      try {
        await how()
      } finally {
        await reload()
      }
    })
  const { salon, status, kind, delivery } = sale
  const note = saleCancelNote(sale, rupees)
  /** Someone who chose to pay later is not asked to pay online. */
  const paysLater = sale.duePaise > 0 && status !== 'awaiting_payment'
  return (
    <>
      <Header onBack={back} right={<IconButton icon={icons.phone} label={`Call ${salon.name}`} onPress={() => void Linking.openURL(`tel:+91${salon.phone}`)} />} title={`Order #${sale.number}`} />
      <ScrollView
        contentContainerStyle={box.content}
        refreshControl={<RefreshControl colors={[color.brand]} onRefresh={() => void reload()} refreshing={false} tintColor={color.brand} />}
      >
        <View accessibilityLiveRegion="polite" style={box.card}>
          <Words style={[text.title, styles.status]}>{describeSale(sale)}</Words>
          <Words style={text.strong}>{sale.name}</Words>
          {sale.answerBy && status === 'awaiting_payment' && <Words>Pay before {showTime(sale.answerBy)}, or the order is closed.</Words>}
          {sale.startsAt && <Words>Starts {showDay(dateOf(sale.startsAt), today)}</Words>}
          {/* The end is the first moment after the last day of a course. */}
          {sale.expiresAt && <Words>{kind === 'plan' ? 'Use it before' : 'Ends'} {showDay(dateOf(kind === 'plan' ? sale.expiresAt : Date.parse(sale.expiresAt) - 1), today)}</Words>}
          {sale.reason ? <Words>{sale.reason}</Words> : null}
        </View>

        {delivery && (
          <View style={box.card}>
            {delivery.code !== null && (
              <View style={box.between}>
                <Words style={styles.shrink}>Tell this code to the delivery partner once you have your order</Words>
                <Words style={[text.title, styles.status]}>{delivery.code}</Words>
              </View>
            )}
            {delivery.rider && isSaleOpen(sale) && (
              <View style={box.between}>
                <View style={styles.shrink}>
                  <Words style={text.strong}>{delivery.rider.name || 'Your delivery partner'}</Words>
                  {delivery.rider.vehicleNumber ? <Words style={text.small}>{delivery.rider.vehicleNumber}</Words> : null}
                </View>
                <IconButton icon={icons.phone} label="Call the delivery partner" onPress={() => void Linking.openURL(`tel:+91${delivery.rider?.phone}`)} />
              </View>
            )}
            <Words style={text.small}>To {[delivery.address.line, delivery.address.landmark, delivery.address.city].filter(Boolean).join(', ')}</Words>
          </View>
        )}

        {sale.sessions.length > 0 && (
          <View style={box.card}>
            <Words style={text.strong}>Your visits</Words>
            {sale.sessions.map((session) => (
              <View key={`${session.serviceId} ${session.optionId}`}>
                <Words>{session.name} ({session.option})</Words>
                <Words style={text.small}>{session.left} left · {session.booked} booked · {session.used} used</Words>
              </View>
            ))}
            {sale.discountBps > 0 && <Words>{percent(sale.discountBps)} off all other services</Words>}
            {status === 'active' && <Button label="Book a visit" onPress={() => open({ id: salon.id, name: 'salon' })} />}
          </View>
        )}

        <View style={box.card}>
          <Words style={text.strong}>{salon.name}</Words>
          <Words>{salon.addressLine}</Words>
        </View>
        {kind === 'product' && (
          <View style={box.card}>
            {sale.lines.map((line) => (
              <View key={line.name} style={box.between}>
                <Words style={styles.shrink}>{line.quantity} × {line.name}</Words>
                <Words>{rupees(line.quantity * line.pricePaise)}</Words>
              </View>
            ))}
            {delivery && (
              <View style={box.between}>
                <Words>Delivery</Words>
                <Words>{delivery.feePaise ? rupees(delivery.feePaise) : 'Free'}</Words>
              </View>
            )}
          </View>
        )}
        <BillCard
          lines={[['Price', sale.totalPaise + sale.couponPaise], [`Coupon ${sale.couponCode}`, -sale.couponPaise], ['Paid', -sale.paidPaise], ['Back in your wallet', sale.refundPaise]]}
          total={paysLater ? (delivery ? 'To pay at the door' : 'To pay when you collect it') : isSaleOpen(sale) ? 'Still to pay' : 'Total'}
          totalPaise={isSaleOpen(sale) ? sale.duePaise : sale.totalPaise}
        />
        {sale.duePaise > 0 && !paysLater && (
          <View style={gap}>
            {modes.online && <Button busy={action.busy} icon={icons.wallet} label={`Pay ${rupees(sale.duePaise)} online`} onPress={() => pay(() => payOnline('sales', id, user.phone))} />}
            {modes.wallet && <TextLink label="Pay from my wallet" onPress={() => pay(() => payFromBalance(id))} />}
          </View>
        )}
        {action.error !== '' && <Words style={text.error}>{action.error}</Words>}
        {note !== '' && (
          <View style={gap}>
            <Words style={text.small}>{note}</Words>
            <TextLink label="Cancel this" onPress={() => setCancelling(true)} tint={color.error} />
          </View>
        )}
        {status === 'active' && note === '' && sale.sessions.some(({ booked }) => booked > 0) && (
          <Words style={text.small}>To cancel this package, first cancel the visits that are booked with it.</Words>
        )}
      </ScrollView>
      {isCancelling && (
        <CancelSheet
          label="Cancel order"
          onCancel={async (reason) => {
            await api(`${path}/cancel`, saleSchema, { body: { reason }, method: 'POST' })
            await reload()
          }}
          onClose={() => setCancelling(false)}
          reasons={reasons}
        />
      )}
    </>
  )
}

const styles = themed(() => ({ shrink: { flexShrink: 1 }, status: { color: color.brand } }))
