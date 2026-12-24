import { useCallback, useState } from 'react'
import { Bike, Clock, Eye, IndianRupee, TriangleAlert } from 'lucide-react'
import { foodReportSchema, type FoodReport } from '@shared/contracts/food'
import { Cell, control, IconButton, SearchBox, StatCards, TableCard, Toolbar, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Note, rupees } from './parts'
import { Contact, count, ExportButtons, Facts, NameButton } from './PersonParts'

type Rider = FoodReport['riders'][number]
const periods = [['', 'All time'], ['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['365', 'Last year']]

const minutesEach = (minutes: number, deliveries: number) => (deliveries ? Math.round(minutes / deliveries) : 0)
/** The share delivered within an hour of the order. */
const onTime = ({ deliveries, overAnHour }: Pick<Rider, 'deliveries' | 'overAnHour'>) =>
  deliveries ? Math.round(((deliveries - overAnHour) / deliveries) * 100) : 0

function Performance({ riders }: { riders: Rider[] }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Rider>()
  const close = useCallback(() => setOpen(undefined), [])
  const found = riders.filter((r) => `${r.name} ${r.phone}`.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown, start, pager } = usePager(found)
  const all = { deliveries: 0, minutes: 0, overAnHour: 0, earnedPaise: 0 }
  for (const rider of riders) for (const key of Object.keys(all) as (keyof typeof all)[]) all[key] += rider[key]

  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Deliveries', value: all.deliveries, note: `By ${count(riders.length)} partners`, icon: Bike },
          { label: 'Average delivery time', value: all.deliveries ? `${minutesEach(all.minutes, all.deliveries)} min` : '—', note: 'From order to door', icon: Clock, tone: 'violet' },
          { label: 'Took over an hour', value: all.overAnHour, icon: TriangleAlert, tone: 'amber' },
          { label: 'Trip pay earned', value: rupees(all.earnedPaise), note: 'With tips', icon: IndianRupee, tone: 'green' },
        ]}
      />
      <Toolbar note="Counted from delivered food orders. The partner with the most deliveries comes first.">
        <SearchBox label="Search delivery man" value={query} onChange={setQuery} />
        <ExportButtons
          title="Delivery partner performance"
          file="delivery-partner-performance"
          columns={['SI', 'Deliveryman', 'Phone', 'Deliveries', 'Average Minutes', 'Within an Hour (%)', 'Over an Hour', 'Earned (Rs)', 'Cash Collected (Rs)']}
          rows={found.map((r, index) => [
            index + 1, r.name, r.phone, r.deliveries, minutesEach(r.minutes, r.deliveries), onTime(r), r.overAnHour, r.earnedPaise / 100, r.cashPaise / 100,
          ])}
        />
      </Toolbar>
      <TableCard
        columns={['SI', 'Deliveryman', 'Contact', 'Deliveries', 'Average Time', 'Within an Hour', 'Earned', { label: 'Action', className: 'text-right' }]}
        isEmpty={!found.length}
        empty="No deliveries found"
        emptyNote="A partner shows here after the first delivered order of the period."
        footer={pager}
      >
        {shown.map((r, index) => (
          <tr key={r.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <NameButton name={r.name} onOpen={() => setOpen(r)} />
            </Cell>
            <Cell>
              <Contact phone={r.phone} email={null} />
            </Cell>
            <Cell>{count(r.deliveries)}</Cell>
            <Cell>{minutesEach(r.minutes, r.deliveries)} min</Cell>
            <Cell>{onTime(r)}%</Cell>
            <Cell className="whitespace-nowrap">{rupees(r.earnedPaise)}</Cell>
            <Cell className="text-right">
              <IconButton icon={Eye} label={`View ${r.name}`} onClick={() => setOpen(r)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
      <Note>There are no star ratings here: customers rate the restaurant after an order, and the app does not ask about the delivery partner.</Note>
      {open && (
        <Window title={open.name || 'No name yet'} note={open.phone} onClose={close}>
          <Facts
            facts={[
              ['Deliveries', count(open.deliveries)],
              ['Average time', `${minutesEach(open.minutes, open.deliveries)} min`],
              ['Within an hour', `${onTime(open)}%`],
              ['Over an hour', count(open.overAnHour)],
              ['Earned', rupees(open.earnedPaise)],
              ['Cash collected', rupees(open.cashPaise)],
            ]}
          />
        </Window>
      )}
    </div>
  )
}

export function PerformancePage() {
  const [days, setDays] = useState('')
  const fetchReport = useCallback(() => api(`/report${days && `?days=${days}`}`, foodReportSchema), [days])
  const state = useLoad(fetchReport)
  return (
    <div className="space-y-6">
      <select aria-label="Period" value={days} onChange={(e) => setDays(e.target.value)} className={control}>
        {periods.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <LoadState {...state}>{({ riders }) => <Performance riders={riders} />}</LoadState>
    </div>
  )
}
