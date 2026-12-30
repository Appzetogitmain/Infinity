import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Image, Pressable, StyleSheet, View } from 'react-native'
import { ChevronDown, ImagePlus, X } from 'lucide-react-native'
import { b2bOrderStateNames, b2bReasonSchema, gstStates, stateName } from '@shared/contracts/b2b'
import type { B2bAddress, B2bBill, B2bOrderState, B2bSupplierOrder } from '@shared/contracts/b2b'
import { ApiRequestError } from '@shared/contracts/http'
import { photoUrl } from '../../api'
import { choosePhoto, uploadPhoto } from '../../photo'
import { colors } from '../../theme'
import { Box, Button, Card, Fill, Input, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { count, rupees, showTime, toneOf } from './model'

export const path = '/b2b/partner'

/** The back button of the phone. */
export function useBack(onBack: () => void) {
  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
}

const reasonOf = (error: unknown) => (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs one change at a time and says how it went. Answers whether it worked. */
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
        } catch (error) {
          say(reasonOf(error))
        }
      })
      return worked
    },
    [run, say]
  )
  return { act, busy }
}

export const Line = ({ label, value }: { label: string; value: string }) => (
  <Row>
    <Fill><Text tone="muted">{label}</Text></Fill>
    <Strong>{value}</Strong>
  </Row>
)
export const showAddress = ({ line, city, stateCode, pincode }: B2bAddress) => `${line}, ${city}, ${stateName(stateCode)} ${pincode}`

/** The names of the statuses as a supplier reads them. */
export const statusName = (status: B2bOrderState) => (status === 'placed' ? 'Waiting for you' : status === 'paid' ? 'Paid: pack it now' : status === 'packed' ? 'Packed: ship it' : status === 'arrived' ? 'Buyer confirms' : status === 'problem' ? 'Buyer: not received' : b2bOrderStateNames[status])

export function OrderCard({ order, onPress }: { order: B2bSupplierOrder; onPress: () => void }) {
  return (
    <Box alert={order.status === 'placed'} onPress={onPress}>
      <Row>
        <Fill><Strong>{order.number}</Strong></Fill>
        <Tag label={statusName(order.status)} tone={toneOf(order.status)} />
      </Row>
      <Text>{order.bill.lines.map((line) => `${line.name} (${line.quantity} ${line.unit})`).join(', ')}</Text>
      <Row>
        <Fill><Text tone="muted">{`${order.buyer.name} · ${showTime(order.createdAt)}`}</Text></Fill>
        <Strong>{rupees(order.bill.totalPaise)}</Strong>
      </Row>
    </Box>
  )
}

/** The goods of an order or purchase, and what they cost. */
export const Items = ({ bill }: { bill: B2bBill }) => (
  <Card title="Goods">
    {bill.lines.map((line) => (
      <Row key={line.productId ?? line.name}>
        <Fill>
          <Strong>{line.name}</Strong>
          <Text tone="muted">{`${count(line.quantity)} ${line.unit} x ${rupees(line.pricePaise)} · GST ${line.gstPercent}%`}</Text>
        </Fill>
        <Strong>{rupees(line.amountPaise)}</Strong>
      </Row>
    ))}
    {bill.discountPaise > 0 && <Line label="Offer" value={rupees(-bill.discountPaise)} />}
    {bill.freightPaise > 0 && <Line label="Freight" value={rupees(bill.freightPaise)} />}
    <Line label="GST" value={rupees(bill.gstPaise)} />
    <Line label="Total" value={rupees(bill.totalPaise)} />
  </Card>
)

/** Asks for the reason before something is refused, cancelled or complained about. */
export function ReasonSheet({ title, label, warning, send, busy, onClose, onSend }: { title: string; label: string; warning?: string; send: string; busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [reason, setReason] = useState('')
  const checked = b2bReasonSchema.safeParse({ reason })
  return (
    <Sheet onClose={onClose} title={title}>
      <Input label={label} maxLength={200} multiline onChangeText={setReason} value={reason} />
      {warning ? <Text tone="danger">{warning}</Text> : null}
      <Button busy={busy} disabled={!checked.success} label={send} onPress={() => checked.success && onSend(checked.data)} tone="danger" />
    </Sheet>
  )
}

/** A field that opens a list under it, for choices that are too many for chips. */
export function Pick({ label, value, options, onPick, error }: { label: string; value: string; options: readonly (readonly [string, string])[]; onPick: (key: string) => void; error?: string | undefined }) {
  const [isOpen, setOpen] = useState(false)
  const name = options.find(([key]) => key === value)?.[1]
  return (
    <View style={styles.field}>
      <Text size="caption" tone="muted">{label}</Text>
      <Pressable accessibilityLabel={`${label}: ${name ?? 'not chosen'}`} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpen(!isOpen)} style={[styles.pick, error ? styles.wrong : null]}>
        <Fill><Text tone={name ? 'body' : 'muted'}>{name ?? 'Choose'}</Text></Fill>
        <ChevronDown color={colors.textMuted} size={18} />
      </Pressable>
      {isOpen && (
        <View style={styles.list}>
          {options.map(([key, one]) => (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: key === value }} key={key} onPress={() => { onPick(key); setOpen(false) }} style={[styles.option, key === value && styles.on]}>
              <Text>{one}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {error ? <Text size="caption" tone="danger">{error}</Text> : null}
    </View>
  )
}

export function AddressFields({ value, onChange, errors }: { value: B2bAddress; onChange: (value: B2bAddress) => void; errors: Record<string, string> }) {
  return (
    <>
      <Input error={errors['address.line']} label="Building, street and area" maxLength={200} onChangeText={(line) => onChange({ ...value, line })} value={value.line} />
      <Input error={errors['address.city']} label="City" maxLength={80} onChangeText={(city) => onChange({ ...value, city })} value={value.city} />
      <Pick error={errors['address.stateCode']} label="State" onPick={(stateCode) => onChange({ ...value, stateCode })} options={gstStates} value={value.stateCode} />
      <Input error={errors['address.pincode']} keyboardType="number-pad" label="Pincode" maxLength={6} onChangeText={(pincode) => onChange({ ...value, pincode })} value={value.pincode} />
    </>
  )
}

/** Photos are uploaded when they are chosen, and kept with the form when it is saved. */
export function Photos({ label, list, max, onChange }: { label: string; list: string[]; max: number; onChange: (list: string[]) => void }) {
  const { act, busy } = useAct()
  const add = () =>
    void act(async () => {
      const photo = await choosePhoto()
      if (!photo) return
      const added = await uploadPhoto(`${path}/photos`, photo)
      onChange(max === 1 ? [added] : [...list.filter((one) => one !== added), added])
    })
  return (
    <View style={styles.field}>
      <Text size="caption" tone="muted">{label}</Text>
      {list.length > 0 && (
        <View style={styles.photos}>
          {list.map((one, i) => (
            <View key={one}>
              <Image accessibilityLabel={`Photo ${i + 1}`} source={{ uri: photoUrl(one) }} style={styles.photo} />
              <Pressable accessibilityLabel={`Remove photo ${i + 1}`} accessibilityRole="button" hitSlop={8} onPress={() => onChange(list.filter((other) => other !== one))} style={styles.remove}>
                <X color={colors.danger} size={14} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {(max === 1 || list.length < max) && <Button busy={busy} icon={ImagePlus} label={max === 1 && list.length ? 'Change photo' : 'Add a photo'} onPress={add} tone="soft" />}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  pick: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 14, borderWidth: 1, flexDirection: 'row', minHeight: 48, paddingHorizontal: 14 },
  wrong: { borderColor: colors.danger },
  list: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 14, borderWidth: 1, overflow: 'hidden' },
  option: { paddingHorizontal: 14, paddingVertical: 12 },
  on: { backgroundColor: colors.soft },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  photo: { backgroundColor: colors.surfaceLight, borderRadius: 14, height: 84, width: 84 },
  remove: { alignItems: 'center', backgroundColor: colors.dangerSoft, borderRadius: 13, height: 26, justifyContent: 'center', position: 'absolute', right: -6, top: -6, width: 26 },
})
