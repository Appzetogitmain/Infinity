import { useCallback, useState } from 'react'
import { Alert, Linking } from 'react-native'
import { foodOrderSchema } from '@shared/contracts/food'
import type { FoodOrderDto, FoodState, OwnedRestaurantDto } from '@shared/contracts/food'
import { ShoppingBag } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Strong, Text } from '../../ui'
import { messageOf, useLoad } from '../../useLoad'
import { actions, actionsFor, describe, rupees, showDate, stageOf } from './model'
import { OrderCard } from './OrderCard'

export const filters = [['all', 'All'], ['new', 'New'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['out', 'Out for delivery'], ['delivered', 'Completed'], ['cancelled', 'Cancelled']] as const
export type Filter = (typeof filters)[number][0]

/** The latest orders, narrowed by the chips in the top bar and by the search box. */
export function Orders({ shop, orders, filter, error, onChanged, onOpen }: { shop: OwnedRestaurantDto; orders: FoodOrderDto[]; filter: Filter; error: string | undefined; onChanged: () => Promise<void>; onOpen: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = orders.filter(
    (order) => (filter === 'all' || stageOf(order.status) === filter) && `${order.number} ${order.customer.name}`.toLowerCase().includes(q)
  )
  return (
    <>
      <Input label="Search order number or customer" onChangeText={setQuery} value={query} />
      {error && <Text tone="danger">{error}</Text>}
      {shown.length === 0 && (
        <Empty icon={ShoppingBag}>{q ? 'No order matches.' : filter === 'all' ? 'No orders yet. New orders show up here the moment they arrive.' : 'No orders in this stage.'}</Empty>
      )}
      {shown.map((order) => (
        <OrderCard key={order.id} onChanged={onChanged} onOpen={() => onOpen(order.id)} order={order} shopId={shop.id} />
      ))}
    </>
  )
}

export function OrderPage({ shopId, id, onBack }: { shopId: string; id: string; onBack: () => void }) {
  const path = `/food/partner/restaurants/${shopId}/orders/${id}`
  const load = useCallback(() => api(path, foodOrderSchema), [path])
  const { data: order, error, reload } = useLoad(load, 10_000)
  return (
    <Page onBack={onBack} title={order ? `Order ${order.number}` : 'Order'}>
      {order ? <Details onChanged={reload} order={order} path={path} /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      {order && error && <Text tone="danger">{error}</Text>}
    </Page>
  )
}

const reasons = ['A dish is not available', 'The kitchen is too busy', 'We are closing'].map((text) => [text, text] as const)

function Details({ order, path, onChanged }: { order: FoodOrderDto; path: string; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState('')
  const { driver, status, bill } = order

  const move = async (to: FoodState, why?: string) => {
    setBusy(true)
    setError('')
    try {
      await api(`${path}/status`, foodOrderSchema, { body: { to, ...(why ? { reason: why } : {}) }, method: 'POST' })
      setRefusing(false)
    } catch (e) {
      setError(messageOf(e))
    }
    await onChanged()
    setBusy(false)
  }

  return (
    <>
      <Text size="title" tone={status === 'delivered' ? 'success' : status.startsWith('cancelled') ? 'danger' : 'body'}>
        {describe(status)}
      </Text>
      {status.startsWith('cancelled') && order.events.at(-1)?.reason && <Text>{order.events.at(-1)?.reason}</Text>}
      <Box>
        {order.lines.map((line, i) => (
          <Row key={i}>
            <Fill>
              <Strong>
                {line.quantity} × {line.name}
                {line.variantName && ` (${line.variantName})`}
              </Strong>
              {line.addons.length > 0 && <Text tone="muted">+ {line.addons.map((addon) => addon.name).join(', ')}</Text>}
            </Fill>
            <Text>{rupees(line.quantity * (line.pricePaise + line.addons.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0)))}</Text>
          </Row>
        ))}
        {order.note !== '' && <Text tone="danger">Note: {order.note}</Text>}
        <Text tone="muted">{order.sendCutlery ? 'Send cutlery' : 'No cutlery needed'}</Text>
      </Box>

      {error !== '' && <Text tone="danger">{error}</Text>}
      {!refusing &&
        actionsFor(order).map((state, i) =>
          i === 0 ? (
            <Button disabled={busy} key={state} label={actions[state]!} onPress={() => void move(state)} />
          ) : (
            <Link disabled={busy} key={state} label={actions[state]!} onPress={() => void move(state)} />
          )
        )}
      {order.next.includes('cancelled_by_restaurant') &&
        (refusing ? (
          <Box>
            <Choices label="Why?" onPress={setReason} options={reasons} value={reason} />
            <Input label="Reason the customer sees" maxLength={300} onChangeText={setReason} value={reason} />
            <Button
              disabled={busy || reason.trim().length < 3}
              label={status === 'created' ? 'Refuse the order' : 'Cancel the order'}
              onPress={() => void move('cancelled_by_restaurant', reason.trim())}
            />
            <Link label="Go back" onPress={() => setRefusing(false)} />
          </Box>
        ) : (
          <Link danger label={status === 'created' ? 'Refuse the order' : 'Cancel the order'} onPress={() => setRefusing(true)} />
        ))}

      <Box>
        <Text size="caption" tone="muted">Delivery partner</Text>
        <Strong>{driver ? driver.name : 'Nobody has taken it yet'}</Strong>
        {driver?.vehicleNumber ? <Text tone="muted">{driver.vehicleNumber}</Text> : null}
        {driver && (
          <Link
            label="Call"
            onPress={() => void Linking.openURL(`tel:${driver.phone}`).catch(() => Alert.alert('Call this number', driver.phone))}
          />
        )}
      </Box>
      <Box>
        <Money label="Dishes" paise={bill.itemsPaise} />
        <Money label="GST" paise={bill.gstPaise} />
        {order.restaurantPaise !== null && <Money label="You get, after commission" paise={order.restaurantPaise} />}
        <Text size="caption" tone="muted">
          For {order.customer.name} · ordered {showDate(order.createdAt)}
        </Text>
      </Box>
    </>
  )
}

const Money = ({ label, paise }: { label: string; paise: number }) => (
  <Row>
    <Fill>
      <Text>{label}</Text>
    </Fill>
    <Strong>{rupees(paise)}</Strong>
  </Row>
)
