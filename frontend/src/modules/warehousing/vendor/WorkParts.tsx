import { decisionNames, degrees, gradeNames, jobStateNames, loadStateNames, type AlarmDto, type JobDto, type LoadDto, type ReturnDto, type RoomDto } from '@shared/contracts/warehousing/work'
import { card, Pill, type Tone } from '../../../admin/look'
import { Bar, dateTime, day, Line, rupees, Shots } from '../parts'

/** Returns, vehicles, packing jobs and cold rooms, as both the seller and the warehouse see them. */

const gradeTones: Record<ReturnDto['grade'], Tone> = { sellable: 'green', repair: 'amber', supplier: 'blue', scrap: 'red', unknown: 'red' }
export const GradePill = ({ value }: { value: ReturnDto['grade'] }) => <Pill tone={gradeTones[value]}>{gradeNames[value]}</Pill>
export const ReturnView = ({ one }: { one: ReturnDto }) => (
  <div className="space-y-4">
    <div className="flex flex-wrap gap-2"><GradePill value={one.grade} />{one.decision && <Pill tone="violet">{decisionNames[one.decision]}</Pill>}{one.doneAt && <Pill tone="green">Finished</Pill>}</div>
    <Shots paths={one.photos} name={one.name || 'Parcel'} />
    <div>
      {one.sku && <Line label="Item">{one.quantity} × {one.sku}, {one.name}{one.batch && `, batch ${one.batch}`}</Line>}
      {one.externalId && <Line label="Order">{one.externalId}</Line>}
      {one.bin && <Line label="Bin">{one.bin}</Line>}
      {one.note && <Line label="Note">{one.note}</Line>}
      {one.result && <Line label="What became of it">{one.result}</Line>}
      <Line label="Came in">{dateTime(one.createdAt)}</Line>
    </div>
  </div>
)

const loadTones: Record<LoadDto['status'], Tone> = { requested: 'amber', loading: 'amber', in_transit: 'blue', arrived: 'violet', closed: 'green', cancelled: 'red' }
export const LoadPill = ({ value }: { value: LoadDto['status'] }) => <Pill tone={loadTones[value]}>{loadStateNames[value]}</Pill>
export const unitsOn = ({ cargo, plan }: LoadDto) => (cargo.length ? cargo.reduce((sum, { loaded }) => sum + loaded, 0) : plan.reduce((sum, { planned }) => sum + planned, 0))
export const loadWords = (row: LoadDto) => `${row.code} ${row.sellerName} ${row.from.name} ${row.to?.name ?? ''} ${row.person?.name ?? ''} ${row.vehicle}`
export const LoadView = ({ load }: { load: LoadDto }) => (
  <div className="space-y-4">
    <LoadPill value={load.status} />
    {load.sealNote && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-700">{load.sealNote}</p>}
    <div>
      <Line label="Seller">{load.sellerName}</Line>
      <Line label="Way">{load.from.name} → {load.to?.name ?? `${load.person?.name}, +91 ${load.person?.phone}`}</Line>
      {load.vehicle && <Line label="Vehicle">{[load.vehicle, load.driver, load.phone && `+91 ${load.phone}`].filter(Boolean).join(', ')}</Line>}
      {load.seal && <Line label="Seal">{load.seal}</Line>}
      {load.leftAt && <Line label="Left">{dateTime(load.leftAt)}</Line>}
      {load.closedAt && <Line label="Finished">{dateTime(load.closedAt)}</Line>}
      {load.note && <Line label="Note">{load.note}</Line>}
    </div>
    <Table head={['Asked for', 'Batch', 'Planned', 'Loaded']} rows={load.plan.map((one) => [`${one.sku}, ${one.name}`, one.batch || '—', one.planned, one.loaded])} />
    {load.cargo.length > 0 && load.to && <Table head={['On the vehicle', 'Batch', 'Loaded', 'Received', 'Refused', 'Lost']} rows={load.cargo.map((one) => [`${one.sku}${one.note ? ` (${one.note})` : ''}`, one.batch || '—', one.loaded, one.received, one.refused, one.lost])} />}
  </div>
)
export const Table = ({ head, rows }: { head: string[]; rows: (string | number)[][] }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="text-xs text-slate-500"><tr>{head.map((label) => <th key={label} className="py-2 pr-3">{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{rows.map((row, i) => <tr key={i}>{row.map((cell, k) => <td key={k} className={`py-2 pr-3 ${k ? '' : 'font-semibold'}`}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>
)

const jobTones: Record<JobDto['status'], Tone> = { requested: 'amber', sample: 'violet', approved: 'blue', done: 'green', cancelled: 'red' }
export const JobPill = ({ value }: { value: JobDto['status'] }) => <Pill tone={jobTones[value]}>{jobStateNames[value]}</Pill>
export const JobView = ({ job }: { job: JobDto }) => (
  <div className="space-y-4">
    <JobPill value={job.status} />
    <div>
      <Line label="Made">{job.made} of {job.quantity}{job.damaged > 0 && `, ${job.damaged} damaged`}</Line>
      <Bar value={job.made} of={job.quantity} />
      {job.parts.map((part) => <Line key={part.sku} label={`In each: ${part.sku}, ${part.name}`}>{part.quantity}</Line>)}
      {job.kind === 'label' && <Line label={`Label for batch ${job.batch || '–'}`}>{job.labelText}{job.labelExpiry && `, expires ${day(job.labelExpiry)}`}</Line>}
      {job.pricePaise > 0 && <Line label="Price">{rupees(job.pricePaise)} each, {rupees(job.pricePaise * job.quantity)} in all</Line>}
      {job.answerNote && <Line label="Note">{job.answerNote}</Line>}
    </div>
    <p className="rounded-xl bg-slate-50 p-4 whitespace-pre-wrap text-slate-700">{job.instruction}</p>
    {job.samplePhoto && <Shots paths={[job.samplePhoto]} name="The sample" />}
  </div>
)

export const alarmTitle = ({ kind, zoneName, tenths }: AlarmDto) => (kind === 'silent' ? `${zoneName}: the sensor is silent` : `${zoneName} was at ${degrees(tenths ?? 0)}`)
export const RoomCard = ({ room, children }: { room: RoomDto; children?: React.ReactNode }) => {
  const isWrong = room.last !== null && (room.last.tenths < room.minTenths || room.last.tenths > room.maxTenths)
  return (
    <section className={`${card} space-y-4 p-6`}>
      <div className="flex items-start justify-between gap-3">
        <div><h2 className="text-lg font-bold">{room.name}</h2><p className="text-sm text-slate-500">{room.warehouseName} · {degrees(room.minTenths)} to {degrees(room.maxTenths)}</p></div>
        {room.last ? <p className={`text-2xl font-bold ${isWrong ? 'text-rose-700' : 'text-sky-700'}`}>{degrees(room.last.tenths)}</p> : <Pill tone="amber">No reading</Pill>}
      </div>
      {room.readings.length > 1 && <Curve room={room} />}
      <p className="text-xs text-slate-500">{room.last ? `Last reading ${dateTime(room.last.at)}` : 'Measure it once to start.'}{room.hasSensor && ' · with a sensor'}</p>
      {children}
    </section>
  )
}
const [W, H] = [600, 140]
/** The last day as a line, over the range that is allowed. */
function Curve({ room: { readings, minTenths, maxTenths } }: { room: RoomDto }) {
  const all = [...readings.map(({ tenths }) => tenths), minTenths, maxTenths]
  const [low, high] = [Math.min(...all) - 10, Math.max(...all) + 10]
  const y = (tenths: number) => H - ((tenths - low) / (high - low)) * H
  const first = Date.parse(readings[0]!.at)
  const time = Math.max(1, Date.parse(readings.at(-1)!.at) - first)
  const points = readings.map(({ at, tenths }) => ({ at, tenths, x: 8 + ((Date.parse(at) - first) / time) * (W - 16) }))
  return (
    <svg role="img" aria-label={`${readings.length} readings in the last day`} viewBox={`0 0 ${W} ${H}`} className="w-full">
      <rect x={0} width={W} y={y(maxTenths)} height={y(minTenths) - y(maxTenths)} rx={8} className="fill-sky-50" />
      <polyline fill="none" strokeWidth={2.5} strokeLinejoin="round" className="stroke-sky-700" points={points.map(({ x, tenths }) => `${x},${y(tenths)}`).join(' ')} />
      {points.map(({ at, tenths, x }) => <circle key={at} cx={x} cy={y(tenths)} r={4} className={tenths < minTenths || tenths > maxTenths ? 'fill-rose-600' : 'fill-sky-700'}><title>{degrees(tenths)}, {dateTime(at)}</title></circle>)}
    </svg>
  )
}
