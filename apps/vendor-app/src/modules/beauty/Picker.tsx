import { useState } from 'react'
import type { ServiceDto, VisitItem } from '@shared/contracts/beauty'
import { Button, Choices, SearchBox, Text } from '../../ui'
import type { Setup } from './data'
import { doersOf, levelNames, priceOf, rupees } from './model'

const ANYONE = 'anyone'

/** Chooses a service with its price, extras and person. Used at the desk and for a change during a visit. */
export function ItemPicker({ setup, action, busy = false, only, onPick }: { setup: Setup; action: string; busy?: boolean; /** Start with this service. */ only?: string; onPick: (item: VisitItem) => void }) {
  const [query, setQuery] = useState('')
  const offered = setup.services.filter((service) => service.isActive && doersOf(setup.staff, service.id).length)
  const [service, setService] = useState<ServiceDto | undefined>(() => offered.find(({ id }) => id === only))
  const [optionId, setOption] = useState(service?.options[0]?.id ?? '')
  const [addonIds, setAddons] = useState<readonly string[]>([])
  const [staffId, setStaff] = useState(ANYONE)
  const shown = offered.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))

  const choose = (id: string) => {
    const next = offered.find((one) => one.id === id)
    setService(next)
    setOption(next?.options[0]?.id ?? '')
    setAddons([])
    setStaff(ANYONE)
  }
  if (!offered.length) return <Text tone="muted">First add a service, and a person who can do it.</Text>

  const item = service && { addonIds: [...addonIds], optionId, serviceId: service.id, staffId: staffId === ANYONE ? null : staffId }
  const people = service ? doersOf(setup.staff, service.id) : []
  const person = people.find(({ id }) => id === staffId)
  return (
    <>
      {offered.length > 8 && <SearchBox label="Search services" onChange={setQuery} value={query} />}
      <Choices label="Service" onPress={choose} options={shown.map(({ id, name }) => [id, name] as const)} value={service?.id} />
      {service && item && (
        <>
          <Choices label="Price" onPress={setOption} options={service.options.map(({ id, label, pricePaise, minutes }) => [id, `${label} · ${rupees(pricePaise)} · ${minutes} min`] as const)} value={optionId} />
          {service.addons.length > 0 && (
            <Choices label="Extras" onPress={(id) => setAddons((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))} options={service.addons.map(({ id, label, pricePaise }) => [id, `${label} · ${rupees(pricePaise)}`] as const)} value={addonIds} />
          )}
          <Choices label="Who does it?" onPress={setStaff} options={[[ANYONE, 'Anyone'], ...people.map(({ id, name, level }) => [id, `${name} · ${levelNames[level]}`] as const)]} value={staffId} />
          <Button busy={busy} label={`${action} · ${person ? '' : 'from '}${rupees(priceOf(service, item, person?.level))}`} onPress={() => onPick(item)} />
        </>
      )}
    </>
  )
}
