import { useState } from 'react'
import { appointmentSchema, walkInSchema } from '@shared/contracts/beauty'
import type { VisitItem } from '@shared/contracts/beauty'
import { api } from '../../api'
import { Box, Card, Empty, Fill, Input, Link, Page, Row, Strong, Text, useSay } from '../../ui'
import { salonPath } from './data'
import type { Setup } from './data'
import { SaveBar } from './look'
import { newId, priceOf, rupees } from './model'
import { useAct } from './parts'
import { ItemPicker } from './Picker'

/** Somebody who came without a booking. They get the next free time of today. */
export function WalkInPage({ salonId, setup, onBack, onBooked }: { salonId: string; setup: Setup; onBack: () => void; onBooked: (id: string) => void }) {
  const say = useSay()
  const { act, busy } = useAct()
  /** One key for this form, so trying again never books twice. A change of the visit is another visit. */
  const [key, setKey] = useState(newId)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [allergies, setAllergies] = useState('')
  const [items, setItems] = useState<VisitItem[]>([])
  const [adding, setAdding] = useState(true)
  const change = (next: VisitItem[]) => {
    setItems(next)
    setKey(newId())
  }

  const send = async () => {
    const checked = walkInSchema.safeParse({ health: { allergies }, items, name, phone: phone.trim() })
    if (!checked.success) return say(checked.error.issues[0]!.message)
    await act(async () => {
      const visit = await api(`${salonPath(salonId)}/walk-ins`, appointmentSchema, { body: checked.data, headers: { 'Idempotency-Key': key }, method: 'POST' })
      onBooked(visit.id)
    }, 'Booked. The time is taken in the calendar.')
  }

  const total = items.reduce((sum, item) => {
    const service = setup.services.find(({ id }) => id === item.serviceId)
    return sum + (service ? priceOf(service, item, setup.staff.find(({ id }) => id === item.staffId)?.level) : 0)
  }, 0)
  const isFrom = items.some(({ staffId }) => !staffId)

  return (
    <Page
      bar={<SaveBar busy={busy} disabled={!items.length} label={items.length ? `Book now, ${isFrom ? 'from ' : ''}${rupees(total)}` : 'Book the next free time'} onPress={() => void send()} />}
      onBack={onBack}
      title="Walk-in customer"
    >
      <Input label="Name" maxLength={80} onChangeText={setName} value={name} />
      <Input keyboardType="phone-pad" label="Phone (optional)" maxLength={10} onChangeText={setPhone} value={phone} />
      <Input label="Allergies (ask the customer)" maxLength={300} onChangeText={setAllergies} value={allergies} />
      {items.map((item, i) => {
        const service = setup.services.find(({ id }) => id === item.serviceId)
        const person = setup.staff.find(({ id }) => id === item.staffId)
        if (!service) return null
        return (
          <Box key={`${item.serviceId}-${i}`}>
            <Row>
              <Fill>
                <Strong>{service.name}</Strong>
                <Text size="caption" tone="muted">{person?.name ?? 'Anyone'}, {person ? '' : 'from '}{rupees(priceOf(service, item, person?.level))}</Text>
              </Fill>
              <Link danger label="Remove" onPress={() => change(items.filter((_, at) => at !== i))} />
            </Row>
          </Box>
        )
      })}
      {!items.length && !adding && <Empty>Choose at least one service.</Empty>}
      {adding ? (
        <Card title="Add a service">
          <ItemPicker
            action="Add"
            onPick={(item) => {
              change([...items, item])
              setAdding(false)
            }}
            setup={setup}
          />
        </Card>
      ) : (
        items.length < 8 && <Link label="+ Add another service" onPress={() => setAdding(true)} />
      )}
    </Page>
  )
}
