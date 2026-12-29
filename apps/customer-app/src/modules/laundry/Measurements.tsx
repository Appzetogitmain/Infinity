import { useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { measurementFields, measurementSchema, orderCardSchema } from '@shared/contracts/laundry'
import type { MeasurementDto } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { Chip, Failed, Field, Header, Notice, Option, Press, Sheet, SkeletonList, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button, color, themed } from '../../ui'
import { useAction, useLaundry } from './store'

const listSchema = z.array(measurementSchema)
const cardsSchema = z.array(orderCardSchema)
const fetchAll = () => api('/laundry/measurements', listSchema)
/** Shops the customer has been to. Only these can be given the measurements. */
const fetchShops = async () => {
  const orders = (await Promise.all((['active', 'scheduled', 'completed'] as const).map((group) => api(`/laundry/orders?group=${group}`, cardsSchema)))).flat()
  return [...new Map(orders.map(({ shop }) => [shop.id, { id: shop.id, name: shop.name }])).values()]
}

/** Body measurements for a tailor. They stay with the customer, who says which shops may read them. */
export function MeasurementsPage() {
  const { back } = useLaundry()
  const { data, error, reload } = useLoad(fetchAll, 0, 'laundry-measurements')
  const [editing, setEditing] = useState<MeasurementDto | 'new'>()
  return (
    <View style={box.fill}>
      <Header onBack={back} title="My measurements" />
      <ScrollView contentContainerStyle={box.content}>
        {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[100, 100]} />) : data.length ? data.map((one) => (
          <Press key={one.id} onPress={() => setEditing(one)} style={box.card}>
            <Words style={text.strong}>{one.label}</Words>
            <Words>{Object.entries(one.values).map(([name, value]) => `${name} ${value}`).join(' · ')} {one.unit}</Words>
            <Words style={text.small}>{one.shops.length ? `Shared with ${one.shops.map(({ name }) => name).join(', ')}` : 'Not shared with anyone'}</Words>
          </Press>
        )) : <Notice body="Save them once and share them with your tailor. You can take it back at any time." icon={icons.person} title="Nothing saved yet" />}
        {data && <Button icon={icons.plus} label="Add measurements" onPress={() => setEditing('new')} />}
      </ScrollView>
      {editing && <Editor key={editing === 'new' ? 'new' : editing.id} old={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} onDone={reload} />}
    </View>
  )
}

function Editor({ old, onDone, onClose }: { old: MeasurementDto | undefined; onDone: () => Promise<void>; onClose: () => void }) {
  const { busy, error, run } = useAction()
  const shops = useLoad(fetchShops, 0, 'laundry-my-shops')
  const [label, setLabel] = useState(old?.label ?? 'Me')
  const [unit, setUnit] = useState<'in' | 'cm'>(old?.unit ?? 'in')
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(old?.values ?? {}).map(([name, value]) => [name, String(value)])))
  const [sharedWith, setSharedWith] = useState(old?.shops.map(({ id }) => id) ?? [])
  const all = [...new Map([...(old?.shops ?? []), ...(shops.data ?? [])].map((shop) => [shop.id, shop])).values()]
  const finish = async () => {
    await onDone()
    onClose()
  }
  const save = () =>
    void run(async () => {
      const filled = Object.fromEntries(Object.entries(values).filter(([, value]) => Number(value) > 0).map(([name, value]) => [name, Number(value)]))
      await api(`/laundry/measurements${old ? `/${old.id}` : ''}`, listSchema, { body: { label: label.trim(), sharedWith, unit, values: filled }, method: old ? 'PUT' : 'POST' })
      await finish()
    })
  const remove = () => Alert.alert('Delete these measurements?', 'The shops cannot read them any more.', [{ style: 'cancel', text: 'No' }, { onPress: () => void run(async () => {
    await api(`/laundry/measurements/${old!.id}`, listSchema, { method: 'DELETE' })
    await finish()
  }), style: 'destructive', text: 'Delete' }])
  return (
    <Sheet footer={<Button busy={busy} label="Save" onPress={save} />} onClose={onClose} title={old ? old.label : 'New measurements'}>
      <Field label="Whose are they?" maxLength={40} onChangeText={setLabel} value={label} />
      <View style={box.row}><Chip label="Inches" on={unit === 'in'} onPress={() => setUnit('in')} /><Chip label="Centimetres" on={unit === 'cm'} onPress={() => setUnit('cm')} /></View>
      <View style={styles.fields}>{measurementFields.map((name) => <Field key={name} keyboardType="decimal-pad" label={name} maxLength={5} onChangeText={(value) => setValues((now) => ({ ...now, [name]: value }))} style={styles.field} value={values[name] ?? ''} />)}</View>
      <Words style={text.strong}>Who may read them?</Words>
      {all.length ? all.map((shop) => <Option key={shop.id} label={shop.name} on={sharedWith.includes(shop.id)} onPress={() => setSharedWith((now) => (now.includes(shop.id) ? now.filter((id) => id !== shop.id) : [...now, shop.id]))} role="checkbox" />) : <Words>After your first order you can share them with that shop.</Words>}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {old && <TextLink label="Delete" onPress={remove} tint={color.error} />}
    </Sheet>
  )
}
const styles = themed(() => ({ fields: { columnGap: 10, flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }, field: { width: '30%' } }))
