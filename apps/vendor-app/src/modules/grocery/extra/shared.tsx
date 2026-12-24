import { useEffect } from 'react'
import { BackHandler, StyleSheet, Text as NativeText, View } from 'react-native'
import type { storeTypes } from '@shared/contracts/grocery'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { colors, fs } from '../../../theme'
import { Tag } from '../../../ui'

/** What every screen of this folder gets: the store that is open in the app, and the way back. */
export type ExtraScreenProps = { store: OwnedStoreDto; onBack: () => void }

/**
 * While `active`, the phone's back button calls `onBack` and nothing else. For a page inside a screen:
 * it closes before the screen does. `onBack` must be stable (useCallback).
 */
export function useBack(active: boolean, onBack: () => void) {
  useEffect(() => {
    if (!active) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [active, onBack])
}

const typeNames: Record<(typeof storeTypes)[number], string> = {
  grocery: 'Grocery',
  kirana: 'Kirana',
  supermarket: 'Supermarket',
  pet: 'Pet supplies',
  electronics: 'Electronics',
  stationery: 'Stationery',
  general: 'General store',
}
export const typeName = (type: OwnedStoreDto['storeType']) => typeNames[type]

/** "Sector 4, Bhopal" */
export const placeOf = ({ area, city }: { area: string; city: string }) => [area, city].filter(Boolean).join(', ')

/** 12050 → "120.50" and 12000 → "120", for a field the seller types rupees into. Whole numbers only. */
export function rupeesText(paise: number) {
  const part = paise % 100
  return `${Math.trunc(paise / 100)}${part ? `.${String(part).padStart(2, '0')}` : ''}`
}

/** Where a store stands: the admin's approval, and the seller's own switch for orders. */
export const StoreTags = ({ store }: { store: Pick<OwnedStoreDto, 'isActive' | 'isAcceptingOrders'> }) => (
  <View style={styles.tags}>
    <Tag label={store.isActive ? 'Approved' : 'Waiting for approval'} tone={store.isActive ? 'success' : 'warning'} />
    <Tag label={store.isAcceptingOrders ? 'Taking orders' : 'Not taking orders'} tone={store.isAcceptingOrders ? 'success' : 'neutral'} />
  </View>
)

/** A name on the left and its value on the right. A long value goes over more lines. */
export const Fact = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.fact}>
    <NativeText style={styles.factLabel}>{label}</NativeText>
    <NativeText style={styles.factValue}>{value}</NativeText>
  </View>
)

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { alignItems: 'flex-start', flexDirection: 'row', gap: 12 },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  factLabel: { color: colors.textSecondary, flexBasis: 'auto', flexGrow: 0, flexShrink: 0, fontSize: fs.card },
  factValue: { color: colors.text, flex: 1, fontSize: fs.card, textAlign: 'right' },
})
