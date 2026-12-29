import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler, Image, NativeModules, Pressable, StyleSheet, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import type { OrderCard, Window } from '@shared/contracts/laundry'
import { can, partnerOrderSchema, staffSchema } from '@shared/contracts/laundry/partner'
import type { OwnShop, PartnerOrder, Permission } from '@shared/contracts/laundry/partner'
import { Shirt } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { choosePhoto, uploadPhoto } from '../../photo'
import { Box, Button, Choices, Fill, Input, Link, Row, Strong, Tag, Text, Thumb, useNow, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { dayOf, dayText, hoursOn, hoursText, nextDays, rupees, shopStateNames, toneOf, windowText } from './model'

export const shopPath = (shopId: string) => `/laundry/partner/shops/${shopId}`

/** The phone's own back button does what the arrow of the page does. */
export function useBack(onBack: (() => void) | undefined) {
  useEffect(() => {
    if (!onBack) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
}

/** The reason of a wrong line says more than "correct the fields". */
export const reasonOf = (error: unknown) => (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs one change at a time and says what the server answered. True when it worked. */
export function useAct() {
  const say = useSay()
  const [busy, run] = useBusy()
  const act = useCallback(
    async (action: () => Promise<unknown>, done = '') => {
      let worked = false
      await run(async () => {
        try {
          await action()
          worked = true
          if (done) say(done, 'success')
        } catch (e) {
          say(reasonOf(e))
        }
      })
      return worked
    },
    [run, say]
  )
  return useMemo(() => ({ act, busy }), [act, busy])
}
export type Act = ReturnType<typeof useAct>

/** The day in India. It changes at midnight, also while a page stays open. */
export const useToday = () => dayOf(useNow(60_000))

/** Everything a page of one shop needs: who asks, what they may do, and how to change an order. */
export type Shop = OwnShop & { path: string; may: (permission: Permission) => boolean }
export const toShop = (shop: OwnShop): Shop => ({ ...shop, may: (permission) => can(shop.role, permission), path: shopPath(shop.id) })
export const changeOrder = (shop: Shop, path: string, body: object = {}): Promise<PartnerOrder> => api(`${shop.path}${path}`, partnerOrderSchema, { body, method: 'POST' })

const staffList = z.array(staffSchema)
export function useStaff(shop: Shop) {
  const load = useCallback(() => api(`${shop.path}/staff`, staffList), [shop.path])
  return useLoad(load, 0, `laundry:staff:${shop.id}`)
}
/** People who can take this work. The owner of a small shop is one of them. */
export function StaffChoice({ shop, permission, value, label, onChange }: { shop: Shop; permission: Permission; value: string | null; label: string; onChange: (id: string | null) => void }) {
  const { data } = useStaff(shop)
  const people = (data ?? []).filter((one) => one.status === 'active' && can(one.role, permission))
  return <Choices label={label} onPress={(id) => onChange(id === value ? null : id)} options={people.map(({ id, name, openWork, role }) => [id, `${role === 'owner' ? `${name} (owner)` : name}${openWork ? ` · ${openWork}` : ''}`] as const)} value={value ?? undefined} />
}

/** A day and a window in which the shop is open. */
export function WindowChoice({ shop, label, value, onChange, days = 14 }: { shop: Pick<OwnShop, 'openTime' | 'closeTime' | 'daysOff'>; label: string; value: Window | undefined; onChange: (window: Window) => void; days?: number }) {
  const now = useNow(60_000)
  const today = dayOf(now)
  const open = nextDays(days, now).flatMap((day) => {
    const hours = hoursOn(shop, day, now)
    return hours.length ? [{ day, hours }] : []
  })
  const chosen = open.find(({ day }) => day === value?.day)
  return (
    <>
      <Choices label={label} onPress={(day) => onChange({ day, hour: open.find((one) => one.day === day)!.hours[0]! })} options={open.map(({ day }) => [day, dayText(day, today)] as const)} value={value?.day} />
      {chosen && <Choices label="Time" onPress={(hour) => onChange({ day: chosen.day, hour: Number(hour) })} options={chosen.hours.map((hour) => [String(hour), hoursText(hour)] as const)} value={String(value?.hour)} />}
    </>
  )
}

/** Photos of the shop, of an item or of finished work. Each is sent at once; tapping one takes it out. */
export function PhotoLine({ photos, label, onChange, max = 6 }: { photos: readonly string[]; label: string; onChange: (photos: string[]) => void; max?: number }) {
  const { act, busy } = useAct()
  const add = () =>
    void act(async () => {
      const chosen = await choosePhoto()
      if (chosen) onChange([...photos, await uploadPhoto('/laundry/partner/photos', chosen)])
    })
  return (
    <View style={styles.photos}>
      {photos.length > 0 && (
        <View style={styles.wrap}>
          {photos.map((path) => (
            <Pressable accessibilityLabel="Remove this photo" accessibilityRole="button" key={path} onPress={() => onChange(photos.filter((one) => one !== path))}><Image source={{ uri: photoUrl(path) }} style={styles.photo} /></Pressable>
          ))}
        </View>
      )}
      {photos.length < max && <Link disabled={busy} label={busy ? 'Sending the photo...' : label} onPress={add} />}
    </View>
  )
}
export const Pictures = ({ photos, label }: { photos: readonly string[]; label: string }) =>
  photos.length ? <View style={styles.wrap}>{photos.map((path) => <Image accessibilityLabel={label} key={path} source={{ uri: photoUrl(path) }} style={styles.photo} />)}</View> : null

/** Android: DeskPackage.kt. A browser and an iPhone have no scanner, so labels can always be tapped or typed. */
const desk = NativeModules.Desk as { scan: () => Promise<string> } | undefined
/** Numbered bags work without a printer: someone looks at each label and taps it. A label that is not expected stops the handover. */
export function BagCheck({ expected, value, onChange }: { expected: readonly string[]; value: readonly string[]; onChange: (codes: string[]) => void }) {
  const say = useSay()
  const [typed, setTyped] = useState('')
  const add = (label: string) => {
    const code = label.trim().toUpperCase()
    if (!code) return
    if (!expected.includes(code)) return say(`${code} does not belong here. Stop and look at the label again.`)
    if (!value.includes(code)) onChange([...value, code])
    setTyped('')
  }
  const scan = () => void desk?.scan().then(add, () => say('The scanner could not open. Tap the labels instead.'))
  return (
    <>
      <Choices label="Tap each bag that you have in your hands" onPress={(code) => onChange(value.includes(code) ? value.filter((one) => one !== code) : [...value, code])} options={expected.map((code) => [code, value.includes(code) ? `✓ ${code}` : code] as const)} value={value} />
      <Row>
        <Fill><Input autoCapitalize="characters" autoCorrect={false} label="Or type a label" maxLength={20} onChangeText={setTyped} onSubmitEditing={() => add(typed)} value={typed} /></Fill>
        {desk ? <Button label="Scan" onPress={scan} tone="soft" /> : <Button disabled={!typed.trim()} label="Add" onPress={() => add(typed)} tone="soft" />}
      </Row>
      <Text tone={value.length === expected.length ? 'success' : 'muted'}>{`${value.length} of ${expected.length} bags`}</Text>
    </>
  )
}

export function OrderRow({ order, onOpen, customer }: { order: OrderCard; onOpen: (id: string) => void; customer?: string | undefined }) {
  const today = useToday()
  const isBefore = ['pending', 'accepted'].includes(order.status)
  return (
    <Box alert={order.isLate} onPress={() => onOpen(order.id)}>
      <Row>
        <Thumb icon={Shirt} image="" size={40} />
        <Fill>
          <Strong>{`#${order.number}${customer ? ` · ${customer}` : ''}`}</Strong>
          <Text size="caption" tone="muted">{order.title}</Text>
        </Fill>
        <Tag label={order.isLate ? 'Late' : shopStateNames[order.status]} tone={toneOf(order)} />
      </Row>
      <Row>
        <Fill><Text size="caption">{`${isBefore ? (order.kind === 'visit' ? 'Visit' : 'Comes in') : 'Due'}: ${windowText(isBefore ? order.startAt : order.dueAt, today)}`}</Text></Fill>
        {order.isExpress && <Tag label="Express" tone="warning" />}
        {order.origin === 'counter' && <Tag label="Counter" />}
        {order.totalPaise > 0 && <Strong>{rupees(order.totalPaise)}</Strong>}
      </Row>
    </Box>
  )
}

export function Line({ name, children }: { name: string; children: ReactNode }) {
  return <Row><Fill><Text tone="muted">{name}</Text></Fill><Strong>{children}</Strong></Row>
}

/** One less, one more, and the number between them. */
export function Count({ label, value, onChange, min = 0, max = 99 }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number }) {
  const step = (by: number) => onChange(Math.min(max, Math.max(min, value + by)))
  return (
    <Row>
      <Fill><Strong>{label}</Strong></Fill>
      <Button disabled={value <= min} label="−" onPress={() => step(-1)} tone="soft" />
      <Strong>{value}</Strong>
      <Button disabled={value >= max} label="+" onPress={() => step(1)} tone="soft" />
    </Row>
  )
}

const styles = StyleSheet.create({ photos: { gap: 6 }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, photo: { borderRadius: 12, height: 68, width: 68 } })
