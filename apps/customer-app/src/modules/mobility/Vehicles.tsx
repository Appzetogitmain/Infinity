/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import type { VehicleKind, VehicleNear } from '@shared/contracts/mobility'
import { photoUrl } from '../../api'
import { Icon, Label, color, themed } from '../../ui'
import { rupees } from './model'
import { Skeleton, Words, box, icons, text } from './parts'

const pictures = {
  auto: require('./images/vehicle-auto.png'),
  bike: require('./images/vehicle-bike.png'),
  car: require('./images/vehicle-car.png'),
} as const satisfies Record<VehicleKind, number>

/** The photo an admin gave the vehicle, or our own picture of its kind. */
export function Picture({ kind, imageUrl = '', width, height }: { kind: VehicleKind; imageUrl?: string; width: number; height: number }) {
  const [failed, setFailed] = useState('')
  const isOwn = !imageUrl || failed === imageUrl
  return (
    <Image
      onError={() => setFailed(imageUrl)}
      resizeMode="contain"
      source={isOwn ? pictures[kind] : { uri: photoUrl(imageUrl) }}
      style={{ height, width }}
    />
  )
}

export type Priced = VehicleNear & { totalPaise: number; beforePaise: number }

/** Only said when there is a real choice: two or more vehicles with different prices. */
function cheapestOf(vehicles: Priced[]) {
  const lowest = Math.min(...vehicles.map(({ totalPaise }) => totalPaise))
  return vehicles.some(({ totalPaise }) => totalPaise > lowest) ? vehicles.find(({ totalPaise }) => totalPaise === lowest) : undefined
}

/** The vehicles of a trip with their prices, and below them the ones that do not make this trip. */
export function VehicleList({
  vehicles,
  others = [],
  chosenId,
  dropAt,
  isParcel = false,
  onPick,
}: {
  vehicles: Priced[]
  others?: VehicleNear[]
  chosenId: string | undefined
  /** When someone would arrive with this vehicle. */
  dropAt?: (etaMinutes: number) => string
  isParcel?: boolean
  onPick: (vehicleTypeId: string) => void
}) {
  const cheapest = cheapestOf(vehicles)
  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {vehicles.map((vehicle) => {
        const { vehicleTypeId, name, seats, description, etaMinutes, totalPaise, beforePaise } = vehicle
        const isOn = vehicleTypeId === chosenId
        const when = [
          etaMinutes === null ? '' : `${etaMinutes} ${etaMinutes === 1 ? 'min' : 'mins'} away`,
          dropAt ? `Drop ${dropAt(etaMinutes ?? 0)}` : '',
        ].filter(Boolean)
        return (
          <Pressable
            accessibilityLabel={[name, ...when, rupees(totalPaise)].join(', ')}
            accessibilityRole="radio"
            accessibilityState={{ checked: isOn }}
            key={vehicleTypeId}
            onPress={() => onPick(vehicleTypeId)}
            style={({ pressed }) => [styles.vehicle, isOn && styles.on, pressed && styles.pressed]}
          >
            <Picture height={42} width={64} {...vehicle} />
            <View style={box.fill}>
              <View style={styles.name}>
                <Label style={styles.nameText}>{name}</Label>
                {vehicle === cheapest && (
                  <View style={styles.tag}>
                    <Label style={styles.tagText}>Cheapest</Label>
                  </View>
                )}
              </View>
              {isOn && description !== '' && <Words style={text.small}>{description}</Words>}
              <View style={styles.facts}>
                <Label style={styles.fact}>{when.join(' • ') || 'Available'}</Label>
                {!isParcel && seats > 0 && (
                  <>
                    <Icon size={12} source={icons.person} tint={color.textMuted} />
                    <Label style={styles.fact}>{String(seats)}</Label>
                  </>
                )}
              </View>
            </View>
            <View style={styles.prices}>
              <Label style={styles.price}>{rupees(totalPaise)}</Label>
              {beforePaise > totalPaise && <Label style={styles.before}>{rupees(beforePaise)}</Label>}
            </View>
          </Pressable>
        )
      })}
      {others.map((vehicle) => (
        <View key={vehicle.vehicleTypeId} style={[styles.vehicle, styles.off]}>
          <Picture height={42} width={64} {...vehicle} />
          <View style={box.fill}>
            <Label style={styles.nameText}>{vehicle.name}</Label>
            <Label style={styles.fact}>Not available for this trip</Label>
          </View>
        </View>
      ))}
    </View>
  )
}

/** The same rows while the prices load, so the page does not jump. */
export const VehicleSkeleton = ({ count = 4 }: { count?: number }) => (
  <View accessibilityLabel="Loading rides" accessible style={styles.list}>
    {Array.from({ length: count }, (_, i) => (
      <View key={i} style={styles.vehicle}>
        <Skeleton height={42} width={64} />
        <View style={[box.fill, styles.waiting]}>
          <Skeleton height={14} width={110} />
          <Skeleton height={11} width={150} />
        </View>
        <Skeleton height={16} width={44} />
      </View>
    ))}
  </View>
)

/** The vehicles that can be booked here, before a drop is chosen. */
export function Explore({ vehicles, onPick }: { vehicles: VehicleNear[] | undefined; onPick: (vehicleTypeId: string) => void }) {
  if (vehicles?.length === 0) return null
  return (
    <View style={styles.explore}>
      <Label style={text.strong}>Explore rides</Label>
      <View style={styles.tiles}>
        {vehicles
          ? vehicles.map((vehicle) => (
              <Pressable
                accessibilityLabel={`Book ${vehicle.name}`}
                accessibilityRole="button"
                key={vehicle.vehicleTypeId}
                onPress={() => onPick(vehicle.vehicleTypeId)}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              >
                <Picture height={40} width={60} {...vehicle} />
                <Label style={styles.tileText}>{vehicle.name}</Label>
              </Pressable>
            ))
          : [0, 1, 2, 3].map((i) => <Skeleton height={92} key={i} style={styles.tileWait} width="23%" />)}
      </View>
    </View>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.7 },
  list: { gap: 4 },
  vehicle: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 16,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  on: { backgroundColor: color.field, borderColor: color.brand, paddingVertical: 10 },
  off: { opacity: 0.45 },
  name: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  nameText: { color: color.text, flexShrink: 1, fontSize: 15, fontWeight: '700' },
  tag: { backgroundColor: '#12A5671F', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { color: '#0B7A4B', fontSize: 11, fontWeight: '700' },
  facts: { alignItems: 'center', flexDirection: 'row', gap: 4, marginTop: 2 },
  fact: { color: color.textMuted, flexShrink: 1, fontSize: 12 },
  prices: { alignItems: 'flex-end' },
  price: { color: color.text, fontSize: 16, fontWeight: '700' },
  before: { color: color.textMuted, fontSize: 12, textDecorationLine: 'line-through' },
  waiting: { gap: 8 },
  explore: { gap: 10, marginTop: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { alignItems: 'center', backgroundColor: color.field, borderRadius: 16, flexBasis: '22%', flexGrow: 1, gap: 6, minHeight: 92, justifyContent: 'center', padding: 8 },
  tileWait: { flexGrow: 1 },
  tileText: { color: color.text, fontSize: 12.5, fontWeight: '600' },
}))
