import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { updateRestaurantSchema } from '@shared/contracts/food'
import type { Holidays, OwnedRestaurantDto, Weekday } from '@shared/contracts/food'
import { X } from 'lucide-react-native'
import { photoUrl } from '../../api'
import { colors, fs } from '../../theme'
import { Button, Card, Choices, Fill, Input, Page, Row, Strong, Tag, Text, Toggle, useSay } from '../../ui'
import { useBusy } from '../../useLoad'
import type { SaveShop } from './Home'
import { HoursEditor } from './Hours'
import type { HoursMode } from './Hours'
import { clock12, dayKey, formToHours, hoursToForm, maskDate, readDay, showDay, showTime, toCount } from './model'

const breaks = [['15', '15 min'], ['30', '30 min'], ['60', '1 hour'], ['120', '2 hours']] as const
const MAX_HOLIDAYS = 60

const Line = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.line}>
    <NativeText style={styles.lineLabel}>{label}</NativeText>
    <NativeText style={styles.lineValue}>{value || '–'}</NativeText>
  </View>
)

/**
 * Restaurant info. On top what works at once: taking orders, and a break that ends by itself.
 * Then what the owner can change at any time and saves together: the description and cover photo, the opening hours
 * of each day, closed days, the cooking time and how far the restaurant delivers.
 * Last the details an admin approved. Those change only through support, so they are shown and not edited.
 */
export function Settings({ shop, now, onSave, onBack }: { shop: OwnedRestaurantDto; now: number; onSave: SaveShop; onBack: () => void }) {
  const say = useSay()
  const [description, setDescription] = useState(shop.description)
  const [cover, setCover] = useState(shop.coverImage)
  const [mode, setMode] = useState<HoursMode>(Object.keys(shop.openingHours).length ? 'hours' : 'always')
  const [hours, setHours] = useState(() => hoursToForm(shop.openingHours))
  // Days that have passed are dropped: they only fill the list.
  const [holidays, setHolidays] = useState<Holidays>(() => shop.holidays.filter(({ date }) => date >= dayKey(new Date())))
  const [newDay, setNewDay] = useState('')
  const [prep, setPrep] = useState(String(shop.prepMinutes))
  const [radius, setRadius] = useState(shop.serviceRadiusKm === null ? '' : String(shop.serviceRadiusKm))
  const [wrongDay, setWrongDay] = useState<Weekday>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const [busyNow, runNow] = useBusy()

  const isOn = shop.isAcceptingOrders
  const isPaused = isOn && shop.pausedUntil !== null && Date.parse(shop.pausedUntil) > now
  /** A switch or a break: shown at once, and said when the server refuses. */
  const change: SaveShop = async (body, shown) => {
    let message = ''
    await runNow(async () => {
      message = await onSave(body, shown)
      if (message) say(message)
    })
    return message
  }

  const addDay = () => {
    const fail = (text: string) => setErrors((old) => ({ ...old, holidays: text }))
    if (!readDay(newDay)) return fail('Enter the day as year, month and day, such as 2027-01-26.')
    if (newDay < dayKey(new Date())) return fail('This day has passed.')
    if (holidays.some(({ date }) => date === newDay)) return fail('This day is already in the list.')
    if (holidays.length >= MAX_HOLIDAYS) return fail(`You can list at most ${MAX_HOLIDAYS} days.`)
    setHolidays([...holidays, { date: newDay, slots: [] }].sort((a, b) => a.date.localeCompare(b.date)))
    setNewDay('')
    fail('')
  }

  const save = () => {
    const wrong: Record<string, string> = {}
    const read = mode === 'always' ? { hours: {} } : formToHours(hours)
    setWrongDay('wrong' in read ? read.wrong : undefined)
    if ('wrong' in read) wrong.hours = `Check the times of ${read.wrong}.`
    else if (mode === 'hours' && !Object.keys(read.hours).length) wrong.hours = 'Open at least one day, or choose "Always open".'
    const prepMinutes = toCount(prep, 5, 180)
    if (prepMinutes === undefined) wrong.prep = 'The cooking time must be 5 to 180 minutes.'
    const km = radius.trim() === '' ? null : /^\d{1,3}(\.\d{1,2})?$/.test(radius.trim()) ? Number(radius) : NaN
    if (km !== null && !(km >= 1 && km <= 100)) wrong.radius = 'The delivery distance must be 1 to 100 km. Leave it empty for the largest allowed.'
    const checked = updateRestaurantSchema.safeParse({
      coverImage: cover.trim(),
      description,
      holidays,
      openingHours: 'hours' in read ? read.hours : {},
      prepMinutes: prepMinutes ?? 30,
      serviceRadiusKm: km === null || Number.isNaN(km) ? null : km,
    })
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const field = String(issue.path[0])
        if (field === 'coverImage') wrong.cover ??= 'The photo must be a link that starts with https://.'
        else if (field === 'description') wrong.description ??= issue.message
        else if (field === 'openingHours') wrong.hours ??= 'Check the opening hours.'
        else wrong.all ??= issue.message
      }
    }
    if (!checked.success || Object.keys(wrong).length) {
      setErrors({ all: 'Some fields need a correction. They are marked in red.', ...wrong })
      return say('Some fields need a correction.')
    }
    setErrors({})
    void run(async () => {
      const message = await onSave(checked.data)
      if (message) setErrors({ all: message })
      else say('Saved.', 'success')
    })
  }

  const image = cover.trim()
  const canPreview = image.startsWith('https://') || image.startsWith('/files/public/')

  return (
    <Page bar={<Button busy={busy} label="Save the changes" onPress={save} />} onBack={onBack} title="Restaurant info">
      <Card title="Taking orders">
        <Row>
          <Fill>
            <Strong>{isPaused ? 'On a break' : isOn ? 'Accepting orders' : 'Not accepting orders'}</Strong>
            <Text size="caption" tone="muted">
              {isPaused
                ? `Opens again by itself at ${showTime(shop.pausedUntil!)}.`
                : !isOn
                  ? 'Customers cannot order until you switch this on.'
                  : shop.isOpen
                    ? 'Customers can order now.'
                    : shop.closedReason || 'Closed right now.'}
            </Text>
          </Fill>
          <Toggle disabled={busyNow} label="Accept orders" onChange={(isAcceptingOrders) => void change({ isAcceptingOrders }, { isAcceptingOrders })} value={isOn} />
        </Row>
        {isPaused ? (
          <Button busy={busyNow} label="End the break now" onPress={() => void change({ pauseMinutes: 0 }, { pausedUntil: null })} tone="soft" />
        ) : (
          isOn && (
            <Choices
              label="Take a break. It ends by itself"
              onPress={(minutes) => {
                if (!busyNow) void change({ pauseMinutes: Number(minutes) }, { pausedUntil: new Date(Date.now() + Number(minutes) * 60_000).toISOString() })
              }}
              options={breaks}
              value={undefined}
            />
          )
        )}
        {!shop.isActive && <Text tone="danger">An admin has switched this restaurant off. Customers cannot see it.</Text>}
      </Card>

      <Card title="What customers read">
        <Input error={errors.description} label="About the restaurant (optional)" maxLength={500} multiline onChangeText={setDescription} placeholder="What you are known for" value={description} />
        {canPreview && <Image accessibilityIgnoresInvertColors accessibilityLabel="The cover photo" source={{ uri: photoUrl(image) }} style={styles.cover} />}
        <Input autoCapitalize="none" autoCorrect={false} error={errors.cover} keyboardType="url" label="Cover photo link, starts with https:// (optional)" maxLength={500} onChangeText={setCover} value={cover} />
      </Card>

      <Card title="Opening hours">
        <HoursEditor form={hours} mode={mode} onChange={setHours} onMode={setMode} wrong={wrongDay} />
        {errors.hours ? <Text size="caption" tone="danger">{errors.hours}</Text> : null}
      </Card>

      <Card title="Closed days">
        <Text size="caption" tone="muted">A festival or a day off. The restaurant takes no orders on these days.</Text>
        {holidays.map((holiday) => (
          <View key={holiday.date} style={styles.holiday}>
            <Fill>
              <NativeText style={styles.lineValue}>{showDay(holiday.date)}</NativeText>
              <NativeText style={styles.lineLabel}>
                {holiday.slots.length ? `Open only ${holiday.slots.map((slot) => `${clock12(slot.open)} – ${clock12(slot.close)}`).join(', ')}` : 'Closed all day'}
              </NativeText>
            </Fill>
            <Pressable accessibilityLabel={`Remove ${showDay(holiday.date)}`} accessibilityRole="button" hitSlop={8} onPress={() => setHolidays(holidays.filter(({ date }) => date !== holiday.date))} style={styles.remove}>
              <X color={colors.danger} size={16} />
            </Pressable>
          </View>
        ))}
        <View style={styles.add}>
          <Fill>
            <Input error={errors.holidays} keyboardType="number-pad" label="Day to close (year-month-day)" maxLength={10} onChangeText={(text) => setNewDay(maskDate(text))} placeholder="2027-01-26" value={newDay} />
          </Fill>
          <View style={styles.addButton}>
            <Button disabled={newDay.length < 10} label="Add" onPress={addDay} tone="soft" />
          </View>
        </View>
      </Card>

      <Card title="Kitchen and delivery">
        <Input error={errors.prep} keyboardType="number-pad" label="Usual cooking time (minutes)" maxLength={3} onChangeText={setPrep} value={prep} />
        <Input error={errors.radius} keyboardType="decimal-pad" label="Deliver up to (km)" maxLength={6} onChangeText={setRadius} placeholder="The largest Infinity allows" value={radius} />
      </Card>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}

      <Card title="Approved details">
        <Row>
          <Fill>
            <Strong>{shop.name}</Strong>
          </Fill>
          {shop.isPureVeg && <Tag label="Pure veg" tone="success" />}
        </Row>
        <Line label="Owner" value={shop.ownerName} />
        <Line label="Phone for customers and drivers" value={shop.phone ? `+91 ${shop.phone}` : ''} />
        <Line label="Address" value={[shop.addressLine, shop.area, shop.city, shop.state, shop.pincode].filter(Boolean).join(', ')} />
        <Line label="Cuisines" value={shop.cuisines.join(', ')} />
        <Line label="FSSAI licence" value={shop.fssaiNumber} />
        <Line label="GST number" value={shop.gstNumber} />
        <Line label="Menu prices" value={shop.priceIncludesGst ? 'Include GST' : 'GST is added on top'} />
        <Line label="Commission to Infinity" value={`${shop.commissionBps / 100}% of the food`} />
        <Text size="caption" tone="muted">An admin approved these details. To change one, ask support.</Text>
      </Card>
    </Page>
  )
}

const styles = StyleSheet.create({
  cover: { borderRadius: 14, height: 140, width: '100%' },
  line: { gap: 1 },
  lineLabel: { color: colors.textSecondary, fontSize: fs.label },
  lineValue: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  holiday: { alignItems: 'center', borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 10 },
  remove: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  add: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  addButton: { paddingTop: 19 },
})
