import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { orderCardSchema } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { Chip, Chips, Failed, Header, Notice, SkeletonList, box, icons } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { color } from '../../ui'
import { OrderRow } from './parts'
import { useLaundry } from './store'

const listSchema = z.array(orderCardSchema)
const groups = [['active', 'Active', 'Nothing is being cleaned right now.'], ['scheduled', 'Scheduled', 'No pickup or visit is planned.'], ['completed', 'Completed', 'Finished orders show here.'], ['cancelled', 'Cancelled', 'Cancelled and returned orders show here.']] as const

export function OrdersPage({ isInFront }: { isInFront: boolean }) {
  const { back, open } = useLaundry()
  const [group, setGroup] = useState<(typeof groups)[number][0]>('active')
  const load = useCallback(() => api(`/laundry/orders?group=${group}`, listSchema), [group])
  const { data, error, isLoading, reload } = useLoad(load, isInFront ? 20_000 : 0, `laundry-orders-${group}`)
  return (
    <View style={box.fill}>
      <Header onBack={back} title="Your laundry orders" />
      <ScrollView contentContainerStyle={box.content} refreshControl={<RefreshControl colors={[color.purple]} onRefresh={() => void reload()} refreshing={false} tintColor={color.purple} />}>
        <Chips>{groups.map(([id, label]) => <Chip key={id} label={label} on={group === id} onPress={() => setGroup(id)} />)}</Chips>
        {isLoading ? <SkeletonList heights={[100, 100, 100]} /> : !data ? <Failed error={error ?? ''} onRetry={() => void reload()} /> : data.length ? data.map((order) => <OrderRow key={order.id} order={order} />)
          : <Notice action={{ label: 'Schedule a pickup', onPress: () => open({ name: 'quick' }) }} body={groups.find(([id]) => id === group)![2]} icon={icons.receipt} title="Nothing here" />}
      </ScrollView>
    </View>
  )
}
