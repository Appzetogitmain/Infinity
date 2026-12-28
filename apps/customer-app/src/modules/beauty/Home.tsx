import { useCallback, useEffect, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import { appointmentSchema, salonSchema, serviceCategories } from '@shared/contracts/beauty'
import type { ServiceCategory } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { Chip, Chips, Failed, Header, IconButton, LiveBar, Notice, SearchBox, SkeletonList, box, icons } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { color, themed } from '../../ui'
import { categoryNames, dateOf, describe, isOpen, showWhen } from './model'
import { gap } from './layout'
import { SalonCard } from './SalonCard'
import { useBeauty } from './store'

const listSchema = z.array(salonSchema)
const visitsSchema = z.array(appointmentSchema)
const fetchVisits = () => api('/beauty/appointments?limit=20', visitsSchema)
const serveOptions = [['women', 'Women'], ['men', 'Men']] as const

/** The first page: salons near the customer. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { user, open, onClose } = useBeauty()
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<ServiceCategory>()
  const [serves, setServes] = useState<'women' | 'men'>()
  const [atHome, setAtHome] = useState(false)
  const [today] = useState(() => dateOf(Date.now()))
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 400)
    return () => clearTimeout(timer)
  }, [typed])

  const { latitude, longitude } = user.place ?? {}
  const query = new URLSearchParams()
  if (latitude !== undefined && longitude !== undefined) {
    query.set('latitude', String(latitude))
    query.set('longitude', String(longitude))
  }
  if (search) query.set('search', search)
  if (category) query.set('category', category)
  if (serves) query.set('serves', serves)
  if (atHome) query.set('atHome', 'true')
  const path = `/beauty/salons?${query.toString()}`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data: salons, error, isLoading, reload } = useLoad(load, 0, path)

  const visits = useLoad(fetchVisits, isInFront ? 30_000 : 0, 'beauty-visits')
  // The one that comes first.
  const next = visits.data?.filter(({ status }) => isOpen(status)).sort((a, b) => a.startAt.localeCompare(b.startAt))[0]

  return (
    <>
      <Header
        onBack={onClose}
        right={
          <>
            <IconButton icon={icons.heart} label="Saved salons" onPress={() => open({ name: 'saved' })} />
            <IconButton icon={icons.bag} label="Your packages, products and courses" onPress={() => open({ name: 'purchases' })} />
            <IconButton icon={icons.receipt} label="Your visits" onPress={() => open({ name: 'visits' })} />
          </>
        }
        title="Beauty & Salon"
      />
      <ScrollView
        contentContainerStyle={[box.content, styles.end]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl colors={[color.brand]} onRefresh={() => void reload()} refreshing={false} tintColor={color.brand} />}
      >
        <SearchBox editable label="Search a salon, area or service" onChange={setTyped} value={typed} />
        <Chips>
          <Chip label="All" on={!category} onPress={() => setCategory(undefined)} />
          {serviceCategories.map((one) => (
            <Chip key={one} label={categoryNames[one]} on={category === one} onPress={() => setCategory(one)} />
          ))}
        </Chips>
        <Chips>
          {serveOptions.map(([id, label]) => (
            <Chip key={id} label={label} on={serves === id} onPress={() => setServes(serves === id ? undefined : id)} />
          ))}
          <Chip label="At my home" on={atHome} onPress={() => setAtHome(!atHome)} />
        </Chips>
        {isLoading ? (
          <SkeletonList heights={[230, 230]} />
        ) : !salons ? (
          <Failed error={error ?? ''} onRetry={() => void reload()} />
        ) : salons.length ? (
          <View style={gap}>{salons.map((salon) => <SalonCard key={salon.id} salon={salon} />)}</View>
        ) : (
          <Notice
            body={latitude === undefined ? 'Try another search or filter.' : 'Try another filter, or pick another place on the home page.'}
            icon={icons.store}
            title="No salons found nearby"
          />
        )}
      </ScrollView>
      {next && (
        <LiveBar body={`${next.salon.name} · ${showWhen(next.startAt, today)}`} icon={icons.clock} onPress={() => open({ id: next.id, name: 'visit' })} raised={false} title={describe(next)} />
      )}
    </>
  )
}

const styles = themed(() => ({ end: { paddingBottom: 120 } }))
