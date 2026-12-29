import { useCallback, useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { bookableIds, shopCardSchema } from '@shared/contracts/laundry'
import type { ServiceId } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { box, Chip, Chips, Failed, Header, icons, Notice, SearchBox, SkeletonList } from './look'
import { filters, sorts } from './Filter'
import { columnsFor } from './model'
import { ServiceTiles, serviceName, ShopRow } from './parts'
import { useLaundry } from './store'

const listSchema = z.array(shopCardSchema)

/** Shops that come to the chosen address. */
export function ShopsPage({ service: start, only = '', title }: { service?: ServiceId | undefined; only?: string | undefined; title: string }) {
  const { back, book, open } = useLaundry()
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [service, setService] = useState(start)
  const [sort, setSort] = useState<(typeof sorts)[number][0]>('near')
  const [on, setOn] = useState<string[]>(only ? [only] : [])
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 400)
    return () => clearTimeout(timer)
  }, [typed])
  const at = book?.address?.location
  const path = at && `/laundry/shops?latitude=${at.latitude}&longitude=${at.longitude}&sort=${sort}&only=${on.join(',')}&search=${encodeURIComponent(search)}${service ? `&service=${service}` : ''}`
  const load = useCallback(async () => (path ? api(path, listSchema) : []), [path])
  const { data, error, isLoading, reload } = useLoad(load, 0, path ?? '')
  return (
    <View style={box.fill}>
      <Header onBack={back} title={service ? serviceName(service) : title} />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <SearchBox label="Search a shop, service or garment" onChange={setTyped} value={typed} />
        <Chips>
          <Chip label="All services" on={!service} onPress={() => setService(undefined)} />
          {(start ? [start, ...bookableIds.filter((id) => id !== start)] : bookableIds).map((id) => <Chip key={id} label={serviceName(id)} on={service === id} onPress={() => setService(id)} />)}
        </Chips>
        <Chips>
          {sorts.map(([id, label]) => <Chip key={id} label={label} on={sort === id} onPress={() => setSort(id)} />)}
          {filters.map(([id, label]) => <Chip key={id} label={label} on={on.includes(id)} onPress={() => setOn((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))} />)}
        </Chips>
        {!at ? <Notice action={{ label: 'Choose an address', onPress: () => open({ name: 'addresses' }) }} icon={icons.pin} title="Where should we collect it?" />
          : isLoading ? <SkeletonList heights={[120, 120, 120]} />
            : error && !data ? <Failed error={error} onRetry={() => void reload()} />
              : data?.length ? data.map((shop) => <ShopRow hasTags key={shop.id} onPress={() => open({ id: shop.id, name: 'shop', ...(service ? { service } : {}) })} shop={shop} />)
                : <Notice action={{ label: 'Change the address', onPress: () => open({ name: 'addresses' }) }} body="Try without filters, or another address." icon={icons.store} title="No shop found" />}
      </ScrollView>
    </View>
  )
}

export function ServicesPage() {
  const { back } = useLaundry()
  const [width, setWidth] = useState(0)
  return (
    <View style={box.fill}>
      <Header onBack={back} title="All services" />
      <ScrollView contentContainerStyle={box.content}>
        <View onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}><ServiceTiles across={columnsFor(width).tiles === 8 ? 6 : 3} ids={[...bookableIds, 'subscription']} /></View>
      </ScrollView>
    </View>
  )
}
