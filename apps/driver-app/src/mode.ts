/** The two halves of the app: passengers, and things to bring. No screens here. */
export type Mode = 'rides' | 'delivery'

/** A parcel of the taxi module is a delivery too. */
export const modeOfService = (service: 'ride' | 'parcel' | 'outstation'): Mode =>
  service === 'parcel' ? 'delivery' : 'rides'

/** The vehicle to draw: deliveries always show the bike with a parcel box, whatever the captain registered. */
export const drawnVehicle = <T extends string>(mode: Mode, own: T): T | 'parcel' => (mode === 'delivery' ? 'parcel' : own)

/** Whether our team lets this driver take passengers. */
export const takesPassengers = (services: readonly string[]) => services.some((service) => service !== 'parcel')
