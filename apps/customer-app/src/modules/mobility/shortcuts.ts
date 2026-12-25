/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { TaxiShortcut } from '@shared/contracts/mobility'
import { useTaxi } from './store'
import type { Route } from './store'

/** The pictures of the services: small for the tiles, big for cards and slides. */
export const serviceArt = {
  bike: { big: require('./images/ride-bike-big.png'), small: require('./images/ride-bike.png') },
  outstation: { big: require('./images/ride-car-big.png'), small: require('./images/ride-car.png') },
  parcel: { big: require('./images/ride-parcel-big.png'), small: require('./images/ride-parcel.png') },
  rental: { big: require('./images/ride-car-big.png'), small: require('./images/ride-car.png') },
  ride: { big: require('./images/ride-car-big.png'), small: require('./images/ride-car.png') },
} as const satisfies Record<TaxiShortcut, { big: number; small: number }>

type Service = Exclude<TaxiShortcut, 'ride'>
export const services: { key: Service; tile: string; title: string; text: string }[] = [
  { key: 'bike', text: 'Quick, affordable rides for one.', tile: 'Bike', title: 'Bike Taxi' },
  { key: 'parcel', text: 'Send documents and gifts across the city.', tile: 'Parcel', title: 'Parcel' },
  { key: 'outstation', text: 'Trips to other cities, one way or round trip.', tile: 'Outstation', title: 'Outstation' },
  { key: 'rental', text: 'Rent a self-drive vehicle for as long as you need.', tile: 'Rental', title: 'Rental' },
]
const pages: Record<TaxiShortcut, Route> = {
  bike: { kind: 'bike', name: 'book' },
  outstation: { name: 'outstation' },
  parcel: { name: 'parcel' },
  rental: { name: 'rent' },
  ride: { name: 'book' },
}

/** The services an admin has not switched off, and how to open one. */
export function useServices() {
  const { config, open } = useTaxi()
  const isOn = (key: TaxiShortcut) => key === 'ride' || config?.services[key] !== false
  return { isOn, openService: (key: TaxiShortcut) => open(pages[key]), shown: services.filter(({ key }) => isOn(key)) }
}
