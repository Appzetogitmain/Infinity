import { useState } from 'react'
import type { ReactNode } from 'react'
import { ownedRestaurantSchema, updateRestaurantSchema } from '@shared/contracts/food'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import type { z } from 'zod'
import { api } from '../../api'
import { Box, Choices, Fill, Link, Row, Strong, Toggle, Button, Input, Text } from '../../ui'
import { messageOf } from '../../useLoad'
import { hoursToText, showDate, textToHours, weekdays } from './model'

const breaks = [['30', '30 min'], ['60', '1 hour'], ['120', '2 hours']] as const
const modes = [['always', 'Always open'], ['hours', 'Set hours']] as const

/** What the owner can change at any time. */
export function Settings({ shop, onChanged, children }: { shop: OwnedRestaurantDto; onChanged: () => Promise<void>; children: ReactNode }) {
  const [mode, setMode] = useState<'always' | 'hours'>(Object.keys(shop.openingHours).length ? 'hours' : 'always')
  const [hours, setHours] = useState(hoursToText(shop.openingHours))
  const [prep, setPrep] = useState(String(shop.prepMinutes))
  const [radius, setRadius] = useState(shop.serviceRadiusKm === null ? '' : String(shop.serviceRadiusKm))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; isError: boolean }>()
  const isOnBreak = shop.pausedUntil !== null && new Date(shop.pausedUntil) > new Date()

  const save = async (body: z.infer<typeof updateRestaurantSchema>, done = '') => {
    setBusy(true)
    setMessage(undefined)
    try {
      await api(`/food/partner/restaurants/${shop.id}`, ownedRestaurantSchema, { body, method: 'PATCH' })
      if (done) setMessage({ isError: false, text: done })
    } catch (e) {
      setMessage({ isError: true, text: messageOf(e) })
    }
    await onChanged()
    setBusy(false)
  }
  const saveForm = () => {
    const wrong = (text: string) => setMessage({ isError: true, text })
    const read = mode === 'always' ? { hours: {} } : textToHours(hours)
    if ('wrong' in read) return wrong(`Write the hours of ${read.wrong} like 09:00-22:00.`)
    if (mode === 'hours' && !Object.keys(read.hours).length) return wrong('Enter the hours of at least one day.')
    const checked = updateRestaurantSchema.safeParse({
      openingHours: read.hours,
      prepMinutes: Number(prep),
      serviceRadiusKm: radius.trim() ? Number(radius) : null,
    })
    if (!checked.success) {
      return wrong(checked.error.issues[0]?.path[0] === 'prepMinutes' ? 'The cooking time must be 5 to 180 minutes.' : 'The delivery distance must be 1 to 100 km.')
    }
    void save(checked.data, 'Saved.')
  }

  return (
    <>
      <Box>
        <Row>
          <Fill>
            <Strong>{shop.isOpen ? 'Open for orders' : 'Closed for orders'}</Strong>
            {!shop.isOpen && <Text size="caption" tone="danger">{shop.closedReason}</Text>}
          </Fill>
          <Toggle disabled={busy} label="Take orders" onChange={(isAcceptingOrders) => void save({ isAcceptingOrders })} value={shop.isAcceptingOrders} />
        </Row>
        {isOnBreak ? (
          <>
            <Text>On a break until {showDate(shop.pausedUntil!)}</Text>
            <Link disabled={busy} label="End the break" onPress={() => void save({ pauseMinutes: 0 })} />
          </>
        ) : (
          <Choices label="Take a break" onPress={(minutes) => void save({ pauseMinutes: Number(minutes) })} options={breaks} value={undefined} />
        )}
      </Box>

      <Box>
        <Choices label="Opening hours" onPress={setMode} options={modes} value={mode} />
        {mode === 'hours' && (
          <>
            <Text size="caption" tone="muted">24-hour time, such as 09:00-15:00, 18:00-23:00. Leave a day empty when you are closed.</Text>
            {weekdays.map((day) => (
              <Input key={day} label={day} onChangeText={(text) => setHours({ ...hours, [day]: text })} placeholder="Closed" value={hours[day]} />
            ))}
          </>
        )}
        <Input keyboardType="number-pad" label="Usual cooking time (minutes)" maxLength={3} onChangeText={setPrep} value={prep} />
        <Input keyboardType="decimal-pad" label="Deliver up to (km). Empty is the largest allowed." maxLength={5} onChangeText={setRadius} value={radius} />
        {message && <Text tone={message.isError ? 'danger' : 'success'}>{message.text}</Text>}
        <Button disabled={busy} label="Save" onPress={saveForm} />
      </Box>

      <Box>
        <Strong>{shop.name}</Strong>
        <Text tone="muted">{[shop.addressLine, shop.area, shop.city, shop.pincode].filter(Boolean).join(', ')}</Text>
        <Text tone="muted">FSSAI {shop.fssaiNumber}</Text>
        <Text tone="muted">Commission {shop.commissionBps / 100}% of the food</Text>
      </Box>
      {children}
    </>
  )
}
