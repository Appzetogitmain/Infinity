import { useState } from 'react'
import type { ReactNode } from 'react'
import { Keyboard, Linking, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { tableBookingSchema } from '@shared/contracts/food/dining'
import type { DiningDto, TableBookingDto } from '@shared/contracts/food/dining'
import { Armchair, Banknote, Check, Eye, PanelLeft, Phone, Plus, ReceiptText, Send, Settings2, Users, X, XCircle } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, RoundButton, SearchBox, Segment, Sheet, Stars, Strong, Tag, Text, useSay } from '../../../ui'
import { messageOf, useBusy } from '../../../useLoad'
import type { useLoad } from '../../../useLoad'
import { rupees, showDate, showTime } from '../model'
import { billFrom, canBill, dayName, emptyRow, missing, rowsOf, tablesIn, tableState, tableTabs, tableTime } from './model'
import type { BillRow, TableTab } from './model'

const STEP = 30
const emptyText: Record<TableTab, string> = {
  today: 'No tables for today. When a customer books one, it shows up here.',
  upcoming: 'No tables for the coming days.',
  history: 'No past tables yet.',
}
const reasons = ['All tables are full', 'We are closed at that time', 'A private event is on'].map((text) => [text, text] as const)

const paidWords = { '': '', cash: 'at the restaurant', online: 'online in the app', wallet: 'from the wallet in the app' } as const

type Ask = { kind: 'bill' | 'cancel' | 'cash' | 'details' | 'no_show'; booking: TableBookingDto }
/** What a sheet sends, after /dining/bookings/:id. */
type SendChange = (path: string, method: 'POST' | 'PUT', body?: unknown) => void

/** The Dining tab: the tables customers booked, from the booking to the paid bill. The left button opens the sidebar with the dining details. */
export function Tables({ action, shopId, dining, bookings, now, onSide }: {
  action: ReactNode
  shopId: string
  dining: DiningDto | undefined
  bookings: ReturnType<typeof useLoad<TableBookingDto[]>>
  now: number
  onSide: () => void
}) {
  const say = useSay()
  const [tab, setTab] = useState<TableTab>('today')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(STEP)
  const [ask, setAsk] = useState<Ask>()
  const [isBusy, run] = useBusy()
  const { data, error, reload, change } = bookings

  const all = data ?? []
  const q = query.trim().toLowerCase()
  const rows = tablesIn(tab, all, now).filter(({ number, customer }) => `${number} ${customer.name} ${customer.phone}`.toLowerCase().includes(q))
  const today = tablesIn('today', all, now)
  const guests = today.reduce((sum, booking) => sum + booking.guests, 0)

  const send = (booking: TableBookingDto, ...[path, method, body]: Parameters<SendChange>) =>
    void run(async () => {
      // Else the search box behind the sheet gets the keyboard when the sheet closes.
      Keyboard.dismiss()
      try {
        const next = await api(`/food/partner/restaurants/${shopId}/dining/bookings/${booking.id}/${path}`, tableBookingSchema, { body, method })
        change((list) => list.map((old) => (old.id === next.id ? next : old)))
        setAsk(undefined)
      } catch (e) {
        say(messageOf(e))
        void reload()
      }
    })

  return (
    <Page
      action={action}
      flush
      lead={<RoundButton icon={PanelLeft} label="Dining details" onPress={onSide} />}
      onRefresh={reload}
      overlay={ask && <AskSheet {...ask} gstBps={dining?.gstBps ?? 0} isBusy={isBusy} key={ask.booking.id} now={now} onClose={() => setAsk(undefined)} onSend={(...change) => send(ask.booking, ...change)} />}
      tail={
        <Segment
          onChange={(next) => {
            setTab(next)
            setLimit(STEP)
          }}
          options={tableTabs.map(([id, label]) => (id === 'history' ? ([id, label] as const) : ([id, label, tablesIn(id, all, now).length] as const)))}
          value={tab}
        />
      }
      title="Dining"
    >
      {dining && !dining.isEnabled && (
        <Box>
          <Strong>Customers cannot book a table yet</Strong>
          <Text tone="muted">{missing(dining).length ? `Fill in: ${missing(dining).join(', ')}. Then switch table bookings on.` : 'Everything is filled in. Switch table bookings on.'}</Text>
          <Button icon={Settings2} label="Set up dining" onPress={onSide} />
        </Box>
      )}
      {today.length > 0 && (
        <Row>
          <Armchair color={colors.accent} size={16} />
          <Text size="caption" tone="muted">{`Today: ${today.length} ${today.length === 1 ? 'table' : 'tables'}, ${guests} ${guests === 1 ? 'guest' : 'guests'}`}</Text>
        </Row>
      )}
      {all.length > 0 && <SearchBox label="Search booking number or customer" onChange={setQuery} value={query} />}
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error && <Text size="caption" tone="danger">{error}</Text>}
          {rows.length === 0 && <Empty icon={Armchair}>{q ? 'No booking matches. Try another number or name.' : emptyText[tab]}</Empty>}
          {rows.slice(0, limit).map((booking) => (
            <TableCard booking={booking} isBusy={isBusy} key={booking.id} now={now} onAsk={(kind) => setAsk({ booking, kind })} />
          ))}
          {rows.length > limit && <Button label={`Show ${Math.min(STEP, rows.length - limit)} more`} onPress={() => setLimit(limit + STEP)} tone="soft" />}
        </>
      )}
    </Page>
  )
}

function TableCard({ booking, now, isBusy, onAsk }: { booking: TableBookingDto; now: number; isBusy: boolean; onAsk: (kind: Ask['kind']) => void }) {
  const { status, payment, bill, customer, guests } = booking
  const [label, tone] = tableState(booking)
  const isDue = status === 'billed' && payment === 'due'
  const isLate = Date.parse(booking.startsAt) < now
  return (
    <Box>
      <Row>
        <Fill><Tag label={label} tone={tone} /></Fill>
        <NativeText style={styles.meta}>{booking.number}</NativeText>
      </Row>
      <Row>
        <View style={styles.when}>
          <NativeText style={styles.time}>{showTime(booking.startsAt)}</NativeText>
          <NativeText style={styles.day}>{dayName(booking.startsAt, now)}</NativeText>
        </View>
        <Fill>
          <Strong>{customer.name}</Strong>
          <View style={styles.guests}>
            <Users color={colors.textSecondary} size={13} />
            <NativeText style={styles.meta}>{guests} {guests === 1 ? 'guest' : 'guests'}</NativeText>
          </View>
        </Fill>
        <Pressable accessibilityLabel={`Details of ${customer.name}`} accessibilityRole="button" hitSlop={6} onPress={() => onAsk('details')} style={styles.eye}>
          <Eye color={colors.accent} size={17} />
        </Pressable>
      </Row>
      {booking.reason !== '' && <Text size="caption" tone="muted">Reason: {booking.reason}</Text>}
      {bill && payment !== 'not_needed' && (
        <View style={styles.bill}>
          <Fill>
            <Text size="caption" tone="muted">{`Food ${rupees(bill.foodPaise)}${bill.gstPaise ? ` + GST ${rupees(bill.gstPaise)}` : ''}`}</Text>
            <NativeText style={styles.billState}>{payment === 'paid' ? `Paid ${paidWords[booking.paymentMethod]}${booking.paidAt ? ` · ${showDate(booking.paidAt)}` : ''}` : 'The customer can pay in the app now'}</NativeText>
          </Fill>
          <NativeText style={styles.total}>{rupees(bill.totalPaise)}</NativeText>
        </View>
      )}
      {booking.review && (
        <View style={styles.review}>
          <Stars value={booking.review.rating} />
          {booking.review.comment !== '' && <Text size="caption" tone="muted">{booking.review.comment}</Text>}
        </View>
      )}
      {status === 'confirmed' && (
        <>
          <Row>
            <Fill><Button disabled={isBusy} icon={XCircle} label="Cancel" onPress={() => onAsk('cancel')} tone="danger" /></Fill>
            {canBill(booking.startsAt, now) && <Fill><Button disabled={isBusy} icon={ReceiptText} label="Make bill" onPress={() => onAsk('bill')} /></Fill>}
          </Row>
          {isLate && <Link disabled={isBusy} label="Did not come" onPress={() => onAsk('no_show')} />}
        </>
      )}
      {isDue && (
        <>
          <Button disabled={isBusy} icon={Banknote} label="Paid at the restaurant" onPress={() => onAsk('cash')} tone="soft" />
          <View style={styles.links}>
            <Link disabled={isBusy} label="Change the bill" onPress={() => onAsk('bill')} />
            <Link danger disabled={isBusy} label="Cancel the bill" onPress={() => onAsk('cancel')} />
          </View>
        </>
      )}
    </Box>
  )
}

/** The dishes with their prices. The GST comes from the admin and is the same for every restaurant. */
function BillSheet({ booking, who, gstBps, isBusy, onClose, onSend }: { booking: TableBookingDto; who: string; gstBps: number; isBusy: boolean; onClose: () => void; onSend: SendChange }) {
  const [rows, setRows] = useState(() => rowsOf(booking.bill))
  const { foodPaise, gstPaise, isReady, items, totalPaise } = billFrom(rows, gstBps)
  const set = (at: number, change: Partial<BillRow>) => setRows(rows.map((row, i) => (i === at ? { ...row, ...change } : row)))
  return (
    <Sheet onClose={onClose} title={booking.bill ? 'Change the bill' : 'Make the bill'}>
      <Text tone="muted">{who}</Text>
      {rows.map(({ name, price }, i) => (
        <View key={i} style={styles.dish}>
          <Fill><Input label={`Dish ${i + 1}`} maxLength={80} onChangeText={(text) => set(i, { name: text })} placeholder="Paneer Tikka" value={name} /></Fill>
          <View style={styles.price}><Input keyboardType="decimal-pad" label="Price (₹)" maxLength={9} onChangeText={(text) => set(i, { price: text })} placeholder="240" value={price} /></View>
          {rows.length > 1 && (
            <Pressable accessibilityLabel={`Remove dish ${i + 1}`} accessibilityRole="button" hitSlop={8} onPress={() => setRows(rows.filter((_, at) => at !== i))} style={styles.remove}>
              <X color={colors.danger} size={18} />
            </Pressable>
          )}
        </View>
      ))}
      <Button disabled={rows.length >= 100} icon={Plus} label="Add another dish" onPress={() => setRows([...rows, emptyRow])} tone="soft" />
      <View style={styles.sums}>
        <Sum label="Dishes" paise={foodPaise} />
        <Sum label={`GST (${gstBps / 100}%)`} paise={gstPaise} />
        <Row>
          <Fill><Strong>Total</Strong></Fill>
          <NativeText style={styles.total}>{rupees(totalPaise)}</NativeText>
        </Row>
      </View>
      <Text size="caption" tone="muted">The bill shows up in the customer’s app with a Pay button.</Text>
      <Button busy={isBusy} disabled={!isReady} icon={Send} label="Send the bill" onPress={() => onSend('bill', 'PUT', { items })} />
    </Sheet>
  )
}
const Sum = ({ label, paise }: { label: string; paise: number }) => (
  <Row>
    <Fill><Text tone="muted">{label}</Text></Fill>
    <Text>{rupees(paise)}</Text>
  </Row>
)

/** Who booked, and the steps that cannot be taken back: the bill, a cancellation, money taken by hand, and guests who did not come. */
function AskSheet({ kind, booking, gstBps, now, isBusy, onClose, onSend }: Ask & { gstBps: number; now: number; isBusy: boolean; onClose: () => void; onSend: SendChange }) {
  const { bill, customer, startsAt, guests } = booking
  const [reason, setReason] = useState('')
  const who = `${customer.name} · ${guests} ${guests === 1 ? 'guest' : 'guests'} · ${tableTime(startsAt, now)}`

  if (kind === 'details') {
    const facts = [['Booking', booking.number], ['Mobile', `+91 ${customer.phone}`], ['Guests', String(guests)], ['Table for', tableTime(startsAt, now)], ['Booked on', showDate(booking.createdAt)], ...(booking.note ? [['Note', booking.note]] : [])]
    return (
      <Sheet onClose={onClose} title={customer.name}>
        {facts.map(([label, value]) => (
          <Row key={label}>
            <Fill><Text tone="muted">{label}</Text></Fill>
            <NativeText selectable style={styles.fact}>{value}</NativeText>
          </Row>
        ))}
        <Button icon={Phone} label={`Call ${customer.name}`} onPress={() => void Linking.openURL(`tel:+91${customer.phone}`).catch(() => {})} />
      </Sheet>
    )
  }
  if (kind === 'bill') return <BillSheet booking={booking} gstBps={gstBps} isBusy={isBusy} onClose={onClose} onSend={onSend} who={who} />
  if (kind === 'cancel') {
    return (
      <Sheet onClose={onClose} title={booking.status === 'billed' ? 'Cancel the bill and the table?' : 'Cancel this table?'}>
        <Text tone="muted">{who}</Text>
        <Choices label="Why?" onPress={setReason} options={reasons} value={reason} />
        <Input label="Reason the customer sees" maxLength={200} onChangeText={setReason} value={reason} />
        <Button busy={isBusy} disabled={reason.trim().length < 3} icon={XCircle} label="Send" onPress={() => onSend('status', 'POST', { reason: reason.trim(), to: 'cancelled_by_restaurant' })} tone="danger" />
      </Sheet>
    )
  }
  return kind === 'cash' ? (
    <Sheet onClose={onClose} title={`Did you get ${rupees(bill?.totalPaise ?? 0)}?`}>
      <Text tone="muted">{who}</Text>
      <Text tone="muted">Only if the guest paid you directly. The bill is then closed and cannot be paid in the app. Our commission on it is taken from your earnings.</Text>
      <Button busy={isBusy} icon={Check} label="Yes, the guest paid me" onPress={() => onSend('paid', 'POST')} />
    </Sheet>
  ) : (
    <Sheet onClose={onClose} title="Did the guests not come?">
      <Text tone="muted">{who}</Text>
      <Text tone="muted">The booking is closed, and no bill can be made for it any more.</Text>
      <Button busy={isBusy} label="They did not come" onPress={() => onSend('status', 'POST', { to: 'no_show' })} tone="danger" />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  meta: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  when: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 14, minWidth: 82, paddingHorizontal: 10, paddingVertical: 8 },
  time: { color: colors.accent, fontSize: fs.card, fontWeight: '700' },
  day: { color: colors.textSecondary, fontSize: fs.label, marginTop: 1 },
  guests: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 3 },
  eye: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  fact: { color: colors.text, flexShrink: 1, fontSize: fs.body, fontWeight: '600', maxWidth: '68%', textAlign: 'right' },
  bill: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 14, flexDirection: 'row', gap: 10, padding: 12 },
  dish: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  price: { width: 104 },
  remove: { alignItems: 'center', height: 48, justifyContent: 'center', width: 26 },
  sums: { backgroundColor: colors.surfaceLight, borderRadius: 14, gap: 8, padding: 12 },
  billState: { color: colors.text, fontSize: fs.label, fontWeight: '600', marginTop: 2 },
  total: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
  review: { gap: 4 },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
})
