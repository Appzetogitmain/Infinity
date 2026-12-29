import { useCallback, useState } from 'react'
import { can } from '@shared/contracts/warehousing'
import type { WarehouseDto } from '@shared/contracts/warehousing'
import { degrees, roomSchema } from '@shared/contracts/warehousing/work'
import type { AlarmDto, RoomDto } from '@shared/contracts/warehousing/work'
import { Snowflake, Thermometer, TriangleAlert, WifiOff } from 'lucide-react-native'
import Svg, { Circle, Polyline, Rect } from 'react-native-svg'
import { z } from 'zod'
import { api } from '../../api'
import { colors } from '../../theme'
import { Button, Fill, Input, Page, Row, Tag, Text, Toggle } from '../../ui'
import { useLoad } from '../../useLoad'
import { Result, RowCard, Section } from './look'
import { niceTime, toTenths, WEB } from './model'
import { pathOf, sellerPath, useAct, useBack, Wait } from './parts'

/** Cold rooms: the last day as a line, readings by hand, and alarms that somebody has to accept. Sellers only look. */

export function ColdPage({ warehouse, onBack }: { /** Without one: the rooms of a seller. */ warehouse?: WarehouseDto; onBack: () => void }) {
  useBack(onBack)
  const path = warehouse ? pathOf(warehouse) : sellerPath
  const { data, error, reload, change } = useLoad(useCallback(() => api(`${path}/cold-rooms`, z.array(roomSchema)), [path]), 30_000)
  const { act, busy } = useAct()
  const send = (at: string, body: object = {}) => act(async () => { const next = await api(`${path}/${at}`, z.array(roomSchema), { body, method: 'POST' }); change(() => next) })
  const alarms = data?.flatMap((room) => room.alarms) ?? []
  const open = alarms.filter(({ closedAt }) => !closedAt)
  const closed = alarms.filter(({ closedAt }) => closedAt)
  const mayRead = warehouse && can(warehouse.role, 'floor')
  return (
    <Page onBack={onBack} onRefresh={reload} title="Cold rooms">
      {!data && <Wait error={error} reload={reload} />}
      {data && !data.length && <Result icon={Snowflake} ink="blue" sub={warehouse ? `Give a zone its lowest and highest temperature at ${WEB}. Then it is watched here.` : 'Rent a zone that is cooled, and you see its temperature and every alarm here.'} title="No cold room yet" />}
      {open.map((one) => <AlarmCard alarm={one} busy={busy} key={one.id} onSend={send} role={warehouse?.role} />)}
      {data?.map((room) => <RoomCard busy={busy} key={`${room.zoneId}${room.last?.at}`} onRead={mayRead ? (tenths) => void send(`cold-rooms/${room.zoneId}/readings`, { tenths }) : undefined} room={room} />)}
      {closed.length > 0 && <Section title="Past alarms" />}
      {closed.slice(0, 50).map((one) => <RowCard icon={TriangleAlert} ink="grey" key={one.id} right={one.kind === 'temperature' ? <Tag label={one.isSafe ? 'Goods safe' : 'Goods blocked'} tone={one.isSafe ? 'success' : 'danger'} /> : undefined} sub={`${niceTime(one.createdAt)} · ${one.action}`} title={titleOf(one)} />)}
    </Page>
  )
}
const titleOf = ({ kind, zoneName, tenths }: AlarmDto) => (kind === 'silent' ? `${zoneName}: the sensor was silent` : `${zoneName}: ${degrees(tenths ?? 0)}`)

const [W, H] = [300, 90]
/** The readings of the last day over the range that is allowed. */
function Curve({ room: { readings, minTenths, maxTenths } }: { room: RoomDto }) {
  const all = [...readings.map(({ tenths }) => tenths), minTenths, maxTenths]
  const [low, high] = [Math.min(...all) - 10, Math.max(...all) + 10]
  const y = (tenths: number) => H - ((tenths - low) / (high - low)) * H
  const first = readings.length ? Date.parse(readings[0]!.at) : 0
  const time = readings.length ? Math.max(1, Date.parse(readings.at(-1)!.at) - first) : 1
  const points = readings.map(({ at, tenths }) => [6 + ((Date.parse(at) - first) / time) * (W - 12), y(tenths), tenths] as const)
  return (
    <Svg accessibilityLabel={`${readings.length} readings in the last day`} height={H} preserveAspectRatio="none" viewBox={`0 0 ${W} ${H}`} width="100%">
      <Rect fill={colors.infoSoft} height={y(minTenths) - y(maxTenths)} rx="6" width={W} x="0" y={y(maxTenths)} />
      <Polyline fill="none" points={points.map(([x, top]) => `${x},${top}`).join(' ')} stroke={colors.info} strokeWidth="2.5" />
      {points.filter(([, , tenths], i) => tenths < minTenths || tenths > maxTenths || i === points.length - 1).map(([x, top, tenths]) => <Circle cx={x} cy={top} fill={tenths < minTenths || tenths > maxTenths ? colors.danger : colors.info} key={x} r="4" />)}
    </Svg>
  )
}

function RoomCard({ room, busy, onRead }: { room: RoomDto; busy: boolean; onRead: ((tenths: number) => void) | undefined }) {
  const [text, setText] = useState('')
  const tenths = toTenths(text)
  const isWrong = room.last !== null && (room.last.tenths < room.minTenths || room.last.tenths > room.maxTenths)
  return (
    <RowCard icon={Snowflake} ink={isWrong ? 'red' : 'blue'} right={room.last ? <Text size="title" tone={isWrong ? 'danger' : 'body'}>{degrees(room.last.tenths)}</Text> : <Tag label="No reading" tone="warning" />} sub={`${room.warehouseName} · ${degrees(room.minTenths)} to ${degrees(room.maxTenths)}`} title={room.name}>
      {room.readings.length > 1 && <Curve room={room} />}
      {room.last && <Text size="caption" tone="muted">{`Last reading ${niceTime(room.last.at)}${room.hasSensor ? ', by the sensor' : ''}`}</Text>}
      {onRead && <Row><Fill><Input label="Thermometer, °C" onChangeText={setText} placeholder="4.5" value={text} /></Fill><Button busy={busy} disabled={tenths === undefined} icon={Thermometer} label="Save" onPress={() => { if (tenths !== undefined) onRead(tenths) }} /></Row>}
    </RowCard>
  )
}

function AlarmCard({ alarm, role, busy, onSend }: { alarm: AlarmDto; role: WarehouseDto['role'] | undefined; busy: boolean; onSend: (at: string, body?: object) => Promise<boolean> }) {
  const [action, setAction] = useState('')
  const [isSafe, setSafe] = useState(false)
  const isSilent = alarm.kind === 'silent'
  return (
    <RowCard icon={isSilent ? WifiOff : TriangleAlert} ink="red" sub={isSilent ? 'Measure it by hand until it works again.' : `${alarm.blocked ? `${alarm.blocked} ${alarm.blocked === 1 ? 'batch' : 'batches'} blocked` : 'No goods were inside'} · ${niceTime(alarm.createdAt)}`} title={isSilent ? `${alarm.zoneName}: the sensor is silent` : `${alarm.zoneName} was at ${degrees(alarm.tenths ?? 0)}`}>
      {!role && <Text tone="muted">{alarm.acceptedAt ? 'Somebody takes care of it.' : 'The warehouse is told.'}</Text>}
      {role && !alarm.acceptedAt && can(role, 'floor') && <Button busy={busy} label="I take care of it" onPress={() => void onSend(`alarms/${alarm.id}/accept`)} />}
      {role && alarm.acceptedAt && !can(role, 'manage') && <Text tone="muted">A manager closes it when the room is right again.</Text>}
      {role && alarm.acceptedAt && can(role, 'manage') && (
        <>
          <Input label="What did you do?" maxLength={500} multiline onChangeText={setAction} value={action} />
          {!isSilent && <Row><Fill><Text>I checked the goods. They can be sold.</Text></Fill><Toggle label="The goods can be sold" onChange={setSafe} value={isSafe} /></Row>}
          <Button busy={busy} disabled={action.trim().length < 5} label="Close the alarm" onPress={() => void onSend(`alarms/${alarm.id}/close`, { action, isSafe: isSilent || isSafe })} />
        </>
      )}
    </RowCard>
  )
}
