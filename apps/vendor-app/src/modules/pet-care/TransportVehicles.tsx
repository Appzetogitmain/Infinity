import { useState } from 'react'
import { sizeNames, sizes } from '@shared/contracts/pet-care'
import type { Size } from '@shared/contracts/pet-care'
import { vehicleInputSchema, vehicleSchema } from '@shared/contracts/pet-care/transport'
import type { VehicleDto } from '@shared/contracts/pet-care/transport'
import { Car } from 'lucide-react-native'
import { api, photoUrl } from '../../api'
import { Box, Button, Empty, Fill, Input, Link, Page, Row, Strong, Tag, Text, Thumb, Toggle, useSay } from '../../ui'
import { useBusy } from '../../useLoad'
import { useSend } from './Bookings'
import { toCount } from './model'
import { Check, PhotoField } from './parts'
import { whyOf } from './why'

const stateWords = { approved: ['Approved', 'success'], pending: ['Being checked', 'warning'], refused: ['Refused', 'danger'] } as const
const cratesOf = (crates: VehicleDto['crates']) => sizes.filter((size) => crates[size] > 0).map((size) => `${crates[size]} ${sizeNames[size].toLowerCase()}`).join(', ')

/** The vehicles of the partner. Only an approved one that is switched on gets offers. */
export function Vehicles({ path, vehicles, onEdit, onChanged }: { path: string; vehicles: VehicleDto[]; onEdit: (vehicle?: VehicleDto) => void; onChanged: () => Promise<unknown> }) {
  const say = useSay()
  const [busy, run] = useBusy()
  const change = (id: string, isActive: boolean) =>
    void run(async () => {
      try {
        await api(`${path}/vehicles/${id}/active`, vehicleSchema, { body: { isActive }, method: 'PUT' })
        await onChanged()
      } catch (e) {
        say(whyOf(e))
      }
    })
  return (
    <>
      {vehicles.length === 0 && <Empty icon={Car}>Add your vehicle. After our team has approved it, trips ring here.</Empty>}
      {vehicles.map((one) => (
        <Box alert={one.approvalStatus === 'refused'} key={one.id}>
          <Row>
            <Thumb icon={Car} image={one.photo && photoUrl(one.photo)} size={48} />
            <Fill>
              <Strong>{one.name}</Strong>
              <Text size="caption" tone="muted">{one.plate}</Text>
            </Fill>
            <Tag label={stateWords[one.approvalStatus][0]} tone={stateWords[one.approvalStatus][1]} />
          </Row>
          <Text>{[one.isClosedCabin && 'Closed cabin', one.hasAc && 'AC', one.hasAirFlow && 'Fresh air in the back'].filter(Boolean).join(' · ') || 'No AC and no fresh air in the back'}</Text>
          <Text size="caption" tone="muted">Crates: {cratesOf(one.crates)}</Text>
          {one.refusalReason ? <Text tone="danger">{one.refusalReason}</Text> : null}
          <Row>
            <Fill><Text>Use it for trips</Text></Fill>
            <Toggle disabled={busy} label={`Use ${one.name} for trips`} onChange={(value) => change(one.id, value)} value={one.isActive} />
          </Row>
          <Link label="Change" onPress={() => onEdit(one)} />
        </Box>
      ))}
      <Button label="Add a vehicle" onPress={() => onEdit()} tone={vehicles.length ? 'soft' : 'primary'} />
    </>
  )
}

export function VehicleForm({ path, vehicle, onBack, onDone }: { path: string; vehicle: VehicleDto | undefined; onBack: () => void; onDone: () => Promise<unknown> }) {
  const [name, setName] = useState(vehicle?.name ?? '')
  const [plate, setPlate] = useState(vehicle?.plate ?? '')
  const [isClosedCabin, setClosed] = useState(vehicle?.isClosedCabin ?? false)
  const [hasAc, setAc] = useState(vehicle?.hasAc ?? false)
  const [hasAirFlow, setAir] = useState(vehicle?.hasAirFlow ?? false)
  const [crates, setCrates] = useState(() => Object.fromEntries(sizes.map((size) => [size, String(vehicle?.crates[size] ?? 0)])) as Record<Size, string>)
  const [photos, setPhotos] = useState<string[]>(vehicle?.photo ? [vehicle.photo] : [])
  const { busy, errors, problem, send } = useSend(async (body) => {
    await api(vehicle ? `${path}/vehicles/${vehicle.id}` : `${path}/vehicles`, vehicleSchema, { body, method: vehicle ? 'PUT' : 'POST' })
    await onDone()
  }, onBack)
  const save = () => {
    // An empty or wrong number is no whole number, so the schema refuses it.
    const counts = Object.fromEntries(sizes.map((size) => [size, crates[size].trim() === '' ? 0 : (toCount(crates[size]) ?? -1)]))
    const checked = vehicleInputSchema.safeParse({ crates: counts, hasAc, hasAirFlow, isClosedCabin, name, photo: photos[0] ?? '', plate })
    if (checked.success) return send(checked.data)
    send({}, Object.fromEntries([...checked.error.issues].reverse().map(({ message, path: [field], code }) => [String(field), field === 'crates' && code !== 'custom' ? 'Enter numbers from 0 to 50.' : message])))
  }
  return (
    <Page onBack={onBack} title={vehicle ? 'Change the vehicle' : 'Add a vehicle'}>
      {vehicle && <Text tone="muted">After a change our team checks the vehicle again. Until then it gets no new trips.</Text>}
      <Input error={errors.name} label="Make and model" maxLength={60} onChangeText={setName} placeholder="Maruti Eeco" value={name} />
      <Input autoCapitalize="characters" autoCorrect={false} error={errors.plate} label="Number plate" maxLength={16} onChangeText={setPlate} placeholder="MP09AB1234" value={plate} />
      <Box>
        <Check label="Closed cabin" onChange={setClosed} value={isClosedCabin} />
        <Check label="AC" onChange={setAc} value={hasAc} />
        <Check label="Fresh air reaches the back" onChange={setAir} value={hasAirFlow} />
        {!hasAirFlow && <Text size="caption" tone="danger">Without fresh air in the back the vehicle cannot be approved.</Text>}
      </Box>
      <Box>
        <Strong>How many crates do you carry?</Strong>
        {sizes.map((size) => <Input key={size} keyboardType="number-pad" label={sizeNames[size]} maxLength={2} onChangeText={(text) => setCrates((now) => ({ ...now, [size]: text }))} value={crates[size]} />)}
        {problem('crates')}
      </Box>
      <PhotoField label="Photo of the back, with a crate (optional)" max={1} onChange={setPhotos} photos={photos} />
      {problem('photo', 'all')}
      <Button busy={busy} label={vehicle ? 'Save and send to our team' : 'Send to our team'} onPress={save} />
    </Page>
  )
}
