/** Vehicles of the first version. More follow when the other mobility features are built. */
export const vehicleTypes = [
  { id: 'cab', label: 'Mini Cab' },
  { id: 'bike', label: 'Bike' },
  { id: 'auto', label: 'Auto' },
] as const
export type VehicleType = (typeof vehicleTypes)[number]['id']

export type Vehicle = { type: VehicleType; plate: string; model: string }

/** Photos a driver sends for the manual check. TODO: the client has to confirm this list. */
export const documents = [
  { id: 'photo', label: 'Your photo' },
  { id: 'licenceFront', label: 'Licence, front' },
  { id: 'licenceBack', label: 'Licence, back' },
  { id: 'registration', label: 'Vehicle RC' },
  { id: 'insurance', label: 'Insurance' },
] as const
export type DocumentId = (typeof documents)[number]['id']
