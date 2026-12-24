import type { ReactNode } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { Star } from 'lucide-react-native'
import { photoUrl } from '../../api'
import { colors } from '../../theme'
import { Box, Button, Fill, Row, Strong, Text } from '../../ui'
import { rupees, showHours } from './model'
import { typeName } from './StoreForm'

/** The store as customers see it, its timings, and the seller's other stores. */
export function StorePage({ store, stores, onEdit, onChoose, onAdd, children }: {
  store: OwnedStoreDto
  stores: OwnedStoreDto[]
  onEdit: () => void
  onChoose: (id: string) => void
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <>
      <Box>
        {store.image !== '' && <Image accessibilityLabel={`Photo of ${store.name}`} source={{ uri: photoUrl(store.image) }} style={styles.cover} />}
        <Row>
          <Fill>
            <Strong>{store.name}</Strong>
            <Text size="caption" tone="muted">{typeName(store.storeType)}</Text>
          </Fill>
          {store.ratingCount > 0 && (
            <View style={styles.rating}>
              <Star color={colors.warning} fill={colors.warning} size={14} />
              <Strong>{store.rating}</Strong>
              <Text size="caption" tone="muted">({store.ratingCount})</Text>
            </View>
          )}
        </Row>
        <Text tone="muted">{[store.addressLine, store.area, store.city, store.state, store.pincode].filter(Boolean).join(', ')}</Text>
        <Text tone="muted">{store.ownerName} · +91 {store.phone}</Text>
      </Box>

      <Box>
        <Strong>Timings</Strong>
        <Fact label="Open" value={showHours(store.openTime, store.closeTime)} />
        <Fact label="Usual delivery time" value={`${store.deliveryMinutes} min`} />
        <Fact label="Smallest order" value={store.minOrderPaise ? rupees(store.minOrderPaise) : 'Any order'} />
        <Fact label="Products" value={String(store.productCount)} />
        <Fact label="Commission" value={`${store.commissionBps / 100}% of the products`} />
        <Text tone={store.isOpen ? 'success' : 'danger'}>{store.isOpen ? 'Open for orders now' : store.closedReason}</Text>
      </Box>
      <Button label="Edit store details and timings" onPress={onEdit} />

      <Strong>Your stores</Strong>
      {stores.map((other) => (
        <Box key={other.id} {...(other.id === store.id ? {} : { onPress: () => onChoose(other.id) })}>
          <Strong>{other.name}</Strong>
          <Text tone="muted">{[other.addressLine, other.area, other.city].filter(Boolean).join(', ')}</Text>
          <Text tone={other.id === store.id ? 'success' : 'muted'}>
            {other.id === store.id ? 'Open now on this phone' : other.isActive ? 'Tap to switch' : 'Waiting for approval. Tap to switch'}
          </Text>
        </Box>
      ))}
      <Button label="Add another store" onPress={onAdd} />
      {children}
    </>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <Row>
    <Fill>
      <Text tone="muted">{label}</Text>
    </Fill>
    <Text>{value}</Text>
  </Row>
)

const styles = StyleSheet.create({
  cover: { aspectRatio: 2.4, borderRadius: 14, width: '100%' },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  rating: { alignItems: 'center', flexBasis: 'auto', flexDirection: 'row', flexGrow: 0, flexShrink: 0, gap: 4 },
})
