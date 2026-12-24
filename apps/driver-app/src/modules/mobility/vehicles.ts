/** Vehicles of the first version. More follow when the other mobility features are built. */
export const vehicleTypes = [
  { id: 'cab', label: 'Mini Cab', server: 'car' },
  { id: 'bike', label: 'Bike', server: 'motorcycle' },
  { id: 'auto', label: 'Auto', server: 'auto' },
] as const
export type VehicleType = (typeof vehicleTypes)[number]['id']

/** The vehicle as this app draws it. Scooters and bicycles, which only deliver, show as a bike. */
export const vehicleOf = (server: string) =>
  vehicleTypes.find((type) => type.server === server) ?? vehicleTypes[1]

/** Photos a driver sends for the manual check. TODO: the client has to confirm this list. */
export const documents = [
  { id: 'photo', label: 'Your photo' },
  { id: 'licenceFront', label: 'Licence, front' },
  { id: 'licenceBack', label: 'Licence, back' },
  { id: 'registration', label: 'Vehicle RC' },
  { id: 'insurance', label: 'Insurance' },
] as const
export type DocumentId = (typeof documents)[number]['id']
