import { useCallback, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Alert, FlatList, Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tableBookingSchema } from '@shared/contracts/food/dining'
import type { TableBookingDto } from '@shared/contracts/food/dining'
import { walletSchema } from '@shared/contracts/payments'
import { z } from 'zod'
import { api } from '../../api'
import { addMoney, allowedWay, payFromBalance, payOnline, usePaymentModes } from '../../kit/pay'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { rupees, showDate } from './model'
import { box, Btn, f, Failed, Footer, Header, IconButton, icons, Option, Photo, Press, SectionTitle, SkeletonList, text, useLook, Words } from './parts'
import type { Shades } from './parts'
import { Rate } from './Rate'
import { useFood } from './store'
import { guestsOf, isDue, isOpenTable, paidWords, tableWords, toAdd } from './tables'

const listSchema = z.array(tableBookingSchema)
const fetchWallet = () => api('/wallet', walletSchema)
const fetchTables = () => api('/food/dining/bookings', listSchema)

/** The tables of this customer. Read again while the page is open, so a new bill shows up by itself. */
export const useTables = (isOn: boolean) => useLoad(fetchTables, isOn ? 15_000 : 0, 'food:tables')

/** The list of booked tables, beside the food orders. */
export function BookingList({ tables }: { tables: ReturnType<typeof useTables> }) {
  const { open, reset, tabSpace } = useFood()
  const { f, Failed, Notice, styles } = useLook(makeStyles)
  const { bottom } = useSafeAreaInsets()
  const [refreshing, setRefreshing] = useState(false)
  const { data, error, reload } = tables
  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }
  return (
    <FlatList
      ListEmptyComponent={
        data ? (
          <Notice action={{ label: 'Find a place', onPress: () => reset({ name: 'dining' }) }} icon={icons.utensils} title="No tables booked yet" />
        ) : error ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : (
          <SkeletonList heights={[120, 120]} />
        )
      }
      contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + 24 }]}
      data={data ?? []}
      keyExtractor={({ id }) => id}
      refreshControl={<RefreshControl colors={[f.red]} onRefresh={() => void refresh()} refreshing={refreshing} tintColor={f.red} />}
      renderItem={({ item }) => <BookingCard booking={item} onOpen={() => open({ name: 'booking', id: item.id })} />}
      showsVerticalScrollIndicator={false}
    />
  )
}

export function BookingCard({ booking, onOpen }: { booking: TableBookingDto; onOpen: () => void }) {
  const { bill, restaurant } = booking
  const [label, , tone] = tableWords(booking)
  const { Photo, StatusPill, styles, text } = useLook(makeStyles)
  return (
    <Press onPress={onOpen} style={styles.card}>
      <View style={box.between}>
        <Label style={styles.kind}>TABLE · {booking.number}</Label>
        <StatusPill label={label} tone={tone} />
      </View>
      <View style={box.row}>
        <Photo icon={icons.store} style={styles.photo} uri={restaurant.image} />
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={styles.shop}>
            {restaurant.name}
          </Label>
          <Label style={text.small}>
            {showDate(booking.startsAt)} · {guestsOf(booking.guests)}
          </Label>
        </View>
        {bill && booking.payment !== 'not_needed' && <Label style={styles.amount}>{rupees(bill.totalPaise)}</Label>}
      </View>
      {isDue(booking) ? (
        <Press onPress={onOpen} style={styles.pay}>
          <Label style={styles.payText}>Pay bill</Label>
        </Press>
      ) : booking.payment === 'paid' && !booking.review ? (
        <Press onPress={onOpen} style={[styles.pay, styles.rate]}>
          <Label style={[styles.payText, styles.rateText]}>Rate your visit</Label>
        </Press>
      ) : null}
    </Press>
  )
}

/** One table: where it stands, the bill with its Pay button, and the rating afterwards. */
export function BookingPage({ id }: { id: string }) {
  const { back } = useFood()
  const [done, setDone] = useState(false)
  const load = useCallback(async () => {
    const booking = await api(`/food/dining/bookings/${id}`, tableBookingSchema)
    setDone(!isOpenTable(booking))
    return booking
  }, [id])
  const { data: booking, error, reload } = useLoad(load, done ? 0 : 5_000)
  return (
    <>
      <Header onBack={back} title={booking ? `Table ${booking.number}` : 'Table'} />
      {booking ? (
        <Details booking={booking} error={error} onChanged={reload} />
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <SkeletonList heights={[130, 150, 160]} />
      )}
    </>
  )
}

const call = (phone: string) => void Linking.openURL(`tel:${phone}`).catch(() => Alert.alert('Call this number', phone))

function Details({ booking, error, onChanged }: { booking: TableBookingDto; error: string | undefined; onChanged: () => Promise<void> }) {
  const { user } = useFood()
  const { bottom } = useSafeAreaInsets()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { bill, payment, restaurant, status } = booking
  const [, sentence, tone] = tableWords(booking)
  const due = isDue(booking)
  const page = useRef<ComponentRef<typeof ScrollView>>(null)
  const { data: wallet, error: walletError, reload: readWallet } = useLoad(fetchWallet)
  const modes = usePaymentModes()
  const [chosen, setWay] = useState<'online' | 'wallet'>('online')
  const way = allowedWay(chosen, ['online', 'wallet'] as const, (one) => modes[one])
  const missing = way === 'wallet' && bill && wallet ? toAdd(bill.totalPaise, wallet.balancePaise) : 0

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setProblem('')
    try {
      await action()
    } catch (e) {
      setProblem(messageOf(e))
    }
    // Also after a refusal: the bill may have changed, or was paid at the restaurant.
    await onChanged()
    setBusy(false)
  }
  const pay = () =>
    act(async () => {
      try {
        if (way === 'online') await payOnline(booking.id, user.phone)
        else if (missing) await addMoney(missing, user.phone)
        else await payFromBalance(booking.id)
        // The thanks and the stars are at the top.
        if (!missing) page.current?.scrollTo({ y: 0 })
      } finally {
        await readWallet()
      }
    })
  const cancel = () =>
    Alert.alert('Cancel this table?', `${restaurant.name}, ${showDate(booking.startsAt)}`, [
      { style: 'cancel', text: 'Keep it' },
      { onPress: () => void act(() => api(`/food/dining/bookings/${booking.id}/cancel`, tableBookingSchema, { method: 'POST' })), style: 'destructive', text: 'Cancel table' },
    ])

  return (
    <>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: (due ? 0 : bottom) + 24 }]} keyboardShouldPersistTaps="handled" ref={page} showsVerticalScrollIndicator={false}>
        {error && <Words style={text.error}>{error} Showing the last known status.</Words>}
        <View accessibilityLiveRegion="polite" style={[styles.hero, { backgroundColor: tone === 'live' ? f.red : tone === 'done' ? f.success : f.text }]}>
          <Words style={styles.heroTitle}>{sentence}</Words>
          <Words style={styles.heroText}>{booking.reason || `${showDate(booking.startsAt)} · ${guestsOf(booking.guests)}`}</Words>
        </View>

        {payment === 'paid' && (
          <Rate
            onChanged={onChanged}
            onSend={(said) => api(`/food/dining/bookings/${booking.id}/review`, tableBookingSchema, { body: said, method: 'POST' })}
            question={`How was your visit to ${restaurant.name}?`}
            review={booking.review}
          />
        )}

        {bill && payment !== 'not_needed' && (
          <>
            <SectionTitle title="Bill" />
            <View style={styles.card}>
              {bill.items.map(({ name, pricePaise }, i) => (
                <Line key={i} label={name} paise={pricePaise} />
              ))}
              {bill.items.length > 0 && <View style={styles.rule} />}
              <Line label="Food and drinks" paise={bill.foodPaise} />
              {bill.gstPaise > 0 && <Line label={`GST (${bill.gstBps / 100}%)`} paise={bill.gstPaise} />}
              <View style={styles.rule} />
              <Line isTotal label={payment === 'paid' ? 'Paid' : 'To pay'} paise={bill.totalPaise} />
              {booking.paidAt && (
                <Label style={text.small}>
                  {paidWords[booking.paymentMethod]} · {showDate(booking.paidAt)}
                </Label>
              )}
            </View>
          </>
        )}

        {due && (
          <>
            <SectionTitle title="Pay with" />
            <View style={styles.card}>
              {modes.online && <Option label="Online: UPI, card or net banking" on={way === 'online'} onPress={() => setWay('online')} role="radio" />}
              {modes.wallet && <Option label="Wallet" on={way === 'wallet'} onPress={() => setWay('wallet')} price={wallet && rupees(wallet.balancePaise)} role="radio" />}
              {missing > 0 && <Words style={text.small}>There is not enough in your wallet. Add {rupees(missing)} first, then pay the bill.</Words>}
              {!wallet && walletError && <Words style={text.error}>{walletError}</Words>}
            </View>
          </>
        )}

        <SectionTitle title="Your table" />
        <View style={styles.card}>
          <View style={box.row}>
            <Photo icon={icons.store} style={styles.photo} uri={restaurant.image} />
            <View style={box.fill}>
              <Words style={styles.strong}>{restaurant.name}</Words>
              <Words style={text.small}>{restaurant.address}</Words>
            </View>
            <IconButton icon={icons.phone} label="Call the restaurant" onPress={() => call(restaurant.phone)} tint={f.red} />
          </View>
          <View style={styles.rule} />
          <Words>
            {showDate(booking.startsAt)} · {guestsOf(booking.guests)}
          </Words>
          {booking.note !== '' && <Words>Note: {booking.note}</Words>}
        </View>
        {status === 'confirmed' && <Words style={text.small}>After the meal the restaurant sends the bill here, and you can pay it in the app.</Words>}
        {!due && problem !== '' && <Words style={text.error}>{problem}</Words>}
        {status === 'confirmed' && <Btn busy={busy} label="Cancel table" onPress={cancel} tone="danger" />}
      </ScrollView>
      {due && bill && (
        <Footer problem={problem}>
          <Btn busy={busy} icon={icons.wallet} disabled={!modes[way] || (way === 'wallet' && !wallet)} label={missing ? `Add ${rupees(missing)} to wallet` : `Pay ${rupees(bill.totalPaise)}`} onPress={() => void pay()} />
        </Footer>
      )}
    </>
  )
}

const Line = ({ label, paise, isTotal = false }: { label: string; paise: number; isTotal?: boolean }) => (
  <View style={box.between}>
    <Label adjustsFontSizeToFit={false} numberOfLines={2} style={[box.fill, isTotal ? styles.strong : styles.lineText]}>
      {label}
    </Label>
    <Label style={isTotal ? styles.amount : styles.lineText}>{rupees(paise)}</Label>
  </View>
)

const makeStyles = (f: Shades) => StyleSheet.create({
  content: { gap: 12, padding: 16, paddingTop: 4 },
  card: { backgroundColor: f.white, borderColor: f.line, borderRadius: 20, borderWidth: 1, boxShadow: '0px 4px 10px #0000000F', gap: 10, padding: 14 },
  kind: { color: f.sub, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  photo: { borderRadius: 14, height: 52, width: 52 },
  shop: { color: f.text, fontSize: 16, fontWeight: '700' },
  strong: { color: f.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
  amount: { color: f.text, fontSize: 17, fontWeight: '800' },
  lineText: { color: f.sub, fontSize: 13.5 },
  rule: { backgroundColor: f.line, height: 1 },
  hero: { borderRadius: 22, padding: 18 },
  heroTitle: { color: f.white, fontSize: 21, fontWeight: '700', lineHeight: 27 },
  heroText: { color: '#FFFFFFE6', fontSize: 13, marginTop: 4 },
  pay: { alignItems: 'center', backgroundColor: f.red, borderRadius: 22, justifyContent: 'center', minHeight: 44 },
  payText: { color: f.white, fontSize: 14.5, fontWeight: '700' },
  rate: { backgroundColor: f.tint },
  rateText: { color: f.red },
})
const styles = makeStyles(f)
