import { useCallback, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { ownedStoreSchema } from '@shared/contracts/grocery/partner'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { ChevronRight, Plus, Star, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../../api'
import { colors } from '../../../theme'
import { Box, Button, Card, Empty, Failed, Fill, Loading, Page, Row, Strong, Tag, Text, Thumb } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { plural, rupees, showDateOnly, showHours } from '../model'
import { AddStore } from './AddStore'
import { Fact, placeOf, StoreTags, typeName, useBack } from './shared'
import type { ExtraScreenProps } from './shared'

const listSchema = z.array(ownedStoreSchema)
const fetchMine = () => api('/grocery/partner/stores', listSchema)

/**
 * Every store of the seller, the details of one, and the form for one more.
 * The module can give `onChoose` to let the seller open another store from here, and `onStoresChanged`
 * to read its own list again after a store was added. Without them the page only shows.
 */
export function StoresScreen({ store, onBack, onChoose, onStoresChanged }: ExtraScreenProps & {
  onChoose?: (id: string) => void
  onStoresChanged?: () => Promise<unknown>
}) {
  const { data: stores, error, reload } = useLoad(fetchMine)
  const [openId, setOpenId] = useState<string>()
  const [adding, setAdding] = useState(false)
  const toList = useCallback(() => {
    setOpenId(undefined)
    setAdding(false)
  }, [])
  const opened = stores?.find(({ id }) => id === openId)
  useBack(adding || opened !== undefined, toList)

  if (adding) {
    return (
      <AddStore
        from={store}
        onBack={toList}
        onDone={async (added) => {
          await Promise.all([reload(), onStoresChanged?.()])
          setAdding(false)
          setOpenId(added.id)
        }}
      />
    )
  }
  if (opened) return <Details isCurrent={opened.id === store.id} onBack={toList} onChoose={onChoose} onRefresh={reload} store={opened} />

  const waiting = stores?.filter(({ isActive }) => !isActive).length ?? 0
  return (
    <Page onBack={onBack} onRefresh={reload} title="My stores">
      {!stores && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {stores && error && <Text tone="danger">{error}</Text>}
      {waiting > 0 && (
        <Text tone="muted">
          {waiting === 1 ? '1 store is' : `${waiting} stores are`} waiting for an admin. Customers can order once {waiting === 1 ? 'it is' : 'they are'} approved.
        </Text>
      )}
      {stores?.length === 0 && <Empty icon={Store}>You have no store yet.</Empty>}
      {stores?.map((one) => (
        <Box key={one.id} onPress={() => setOpenId(one.id)}>
          <Row>
            <Thumb icon={Store} image={photoUrl(one.image)} size={56} />
            <Fill>
              <Strong>{one.name}</Strong>
              <Text size="caption" tone="muted">{[typeName(one.storeType), placeOf(one)].filter(Boolean).join(' · ')}</Text>
              <Text size="caption" tone="muted">{plural(one.productCount, 'product')}</Text>
            </Fill>
            <ChevronRight color={colors.textMuted} size={18} />
          </Row>
          <View style={styles.tags}>
            <StoreTags store={one} />
            {one.id === store.id && <Tag label="Open on this phone" tone="info" />}
          </View>
        </Box>
      ))}
      {stores && <Button icon={Plus} label="Add store" onPress={() => setAdding(true)} />}
    </Page>
  )
}

function Details({ store, isCurrent, onBack, onChoose, onRefresh }: {
  store: OwnedStoreDto
  isCurrent: boolean
  onBack: () => void
  onChoose: ((id: string) => void) | undefined
  onRefresh: () => Promise<unknown>
}) {
  const address = [store.addressLine, store.area, store.city, store.state, store.pincode].filter(Boolean).join(', ')
  return (
    <Page onBack={onBack} onRefresh={onRefresh} title={store.name}>
      <Box>
        {store.image !== '' && <Image accessibilityLabel={`Photo of ${store.name}`} source={{ uri: photoUrl(store.image) }} style={styles.cover} />}
        <Row>
          <Fill>
            <Strong>{store.name}</Strong>
            <Text size="caption" tone="muted">{typeName(store.storeType)}</Text>
          </Fill>
          {store.ratingCount > 0 && (
            <View accessibilityLabel={`Rated ${store.rating} by ${plural(store.ratingCount, 'customer')}`} accessible style={styles.rating}>
              <Star color={colors.amber} fill={colors.amber} size={14} />
              <Strong>{store.rating}</Strong>
              <Text size="caption" tone="muted">({store.ratingCount})</Text>
            </View>
          )}
        </Row>
        <StoreTags store={store} />
        <Text tone={store.isOpen ? 'success' : 'danger'}>{store.isOpen ? 'Open for orders now' : store.closedReason}</Text>
      </Box>

      <Card title="Address and contact">
        <Fact label="Address" value={address} />
        <Fact label="Owner" value={store.ownerName} />
        <Fact label="Phone for customers" value={`+91 ${store.phone}`} />
      </Card>

      <Card title="Selling">
        <Fact label="Open" value={showHours(store.openTime, store.closeTime)} />
        <Fact label="Usual delivery time" value={`${store.deliveryMinutes} min`} />
        <Fact label="Smallest order" value={store.minOrderPaise ? rupees(store.minOrderPaise) : 'Any order'} />
        <Fact label="Products" value={String(store.productCount)} />
        <Fact label="Commission" value={`${store.commissionBps / 100}% of the products`} />
        <Fact label="Added on" value={showDateOnly(store.createdAt)} />
      </Card>

      <Box>
        {isCurrent ? (
          <Text tone="success">This store is open on this phone now.</Text>
        ) : onChoose ? (
          <Button label="Open this store" onPress={() => onChoose(store.id)} />
        ) : (
          <Text tone="muted">Open this store from the home screen.</Text>
        )}
      </Box>
    </Page>
  )
}

const styles = StyleSheet.create({
  tags: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cover: { aspectRatio: 2.4, borderRadius: 14, width: '100%' },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  rating: { alignItems: 'center', flexBasis: 'auto', flexDirection: 'row', flexGrow: 0, flexShrink: 0, gap: 4 },
})
