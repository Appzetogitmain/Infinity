import { useState } from 'react'
import type { ReactNode } from 'react'
import { serviceCategories } from '@shared/contracts/beauty'
import type { ServiceCategory, ServiceDto } from '@shared/contracts/beauty'
import { Scissors } from 'lucide-react-native'
import { Choices, Empty, Heading, SearchBox, Tag } from '../../ui'
import { List, ListRow } from './look'
import { categoryNames, fromPrice, plural, rupees } from './model'

/** What the salon offers, as its price list: one card for each kind. */
export function Services({ services, onOpen }: { services: readonly ServiceDto[]; onOpen: (service: ServiceDto) => void }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<ServiceCategory | 'all'>('all')
  if (!services.length) return <Empty icon={Scissors}>Add what you offer, with prices and times. Customers book from this list.</Empty>

  const kinds = serviceCategories.filter((one) => services.some(({ category }) => category === one))
  const found = services.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))
  const shown = kinds.filter((kind) => (picked === 'all' || picked === kind) && found.some(({ category }) => category === kind))
  const minutes = ({ options }: ServiceDto) => Math.min(...options.map((option) => option.minutes))
  return (
    <>
      {services.length > 6 && <SearchBox label="Search your services" onChange={setQuery} value={query} />}
      {kinds.length > 1 && <Choices inBar label="Kind" onPress={setPicked} options={[['all', 'All'], ...kinds.map((kind) => [kind, categoryNames[kind]] as const)]} value={picked} />}
      {!shown.length && <Empty icon={Scissors}>No service with this name.</Empty>}
      {shown.map((kind) => (
        <ServiceGroup key={kind} name={categoryNames[kind]}>
          {found.filter(({ category }) => category === kind).map((service) => (
            <ListRow
              end={`${service.options.length > 1 ? 'from ' : ''}${rupees(fromPrice(service))}`}
              icon={Scissors}
              image={service.image}
              isOff={!service.isActive}
              key={service.id}
              note={service.description}
              onPress={() => onOpen(service)}
              sub={[`${minutes(service)} min`, service.options.length > 1 && plural(service.options.length, 'choice'), service.isAtHome && 'also at home'].filter(Boolean).join(', ')}
              tag={!service.isActive ? <Tag label="Off" /> : service.comboOf.length > 0 ? <Tag label="Combo" tone="info" /> : undefined}
              title={service.name}
            />
          ))}
        </ServiceGroup>
      ))}
    </>
  )
}

const ServiceGroup = ({ name, children }: { name: string; children: ReactNode }) => (
  <>
    <Heading>{name}</Heading>
    <List>{children}</List>
  </>
)
