import { useCallback, useState } from 'react'
import { z } from 'zod'
import { packSchema, packStates, type PackDto, type PackEntryKind, type PackState } from '@shared/contracts/pet-care/packs'
import { Cell, Pill, SearchBox, smallButton, TableCard, Toolbar, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { EndBox, Facts, has, right, StateFilter } from './Orders'
import { api, dateTime, day, rupees, Two } from './parts'

const packWords: Record<PackState, [string, Tone]> = {
  awaiting_payment: ['Waiting for the payment', 'amber'], active: ['Active', 'blue'], finished: ['Used up', 'green'], cancelled: ['Cancelled', 'grey'], expired: ['Time is over', 'grey'],
}
const entryWords: Record<PackEntryKind, string> = { bought: 'Paid', used: 'Used', missed: 'Missed', returned: 'Paid back', expired: 'Not used in time' }
const units = (count: number, kind: PackDto['kind']) => `${count} ${kind === 'training' ? 'lesson' : 'day'}${count === 1 ? '' : 's'}`
const noteOf = (note: string) => (/^\d{4}-\d{2}-\d{2}$/.test(note) ? day(note) : note)
const packsSchema = z.array(packSchema)

export function PacksPage() {
  const [status, setStatus] = useState<PackState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/packs${status ? `?status=${status}` : ''}`, packsSchema), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((p) => has(search, p.name, p.pet.name, p.provider.name, p.provider.phone, p.customer.name, p.customer.phone, p.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Days of daycare and training lessons that are paid before. The partner earns each one when it is used.">
            <StateFilter value={status} onChange={setStatus} states={packStates.map((one) => [one, packWords[one][0]])} />
            <SearchBox label="Search by pet, partner, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard
            columns={['Pack', 'Pet', 'Customer', 'Partner', 'Left', 'Price', 'Status', right]} isEmpty={!found.length} empty="No Data Found"
            emptyNote={search ? 'Nothing matches your search' : status ? 'No pack has this status' : 'No pack was sold yet'} footer={pager}
          >
            {shown.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/80">
                <Cell><Two top={p.name} bottom={p.kind === 'training' ? 'Training' : (p.space?.name ?? 'Daycare')} /></Cell>
                <Cell>{p.pet.name}</Cell>
                <Cell><Two top={p.customer.name || 'Customer'} bottom={p.customer.phone} /></Cell>
                <Cell><Two top={p.provider.name} bottom={p.provider.phone} /></Cell>
                <Cell><Two top={`${p.left} of ${units(p.units, p.kind)}`} bottom={p.endsOn ? `Until ${day(p.endsOn)}` : ''} /></Cell>
                <Cell><Two top={rupees(p.totalPaise)} bottom={p.refundPaise ? `${rupees(p.refundPaise)} given back` : p.duePaise ? `${rupees(p.duePaise)} to pay` : ''} /></Cell>
                <Cell><Pill tone={packWords[p.status][1]}>{packWords[p.status][0]}</Pill></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(p.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <PackWindow pack={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function PackWindow({ pack: p, onClose, onChanged }: { pack: PackDto; onClose: () => void; onChanged: () => Promise<void> }) {
  return (
    <Window wide title={`${p.name} for ${p.pet.name}`} note={`Ordered ${dateTime(p.createdAt)}, number ${p.id}`} onClose={onClose}>
      <Pill tone={packWords[p.status][1]}>{packWords[p.status][0]}</Pill>
      <Facts
        facts={[
          ['Customer', `${p.customer.name || 'Customer'}, ${p.customer.phone}`], ['Partner', `${p.provider.name}, ${p.provider.phone}`], ['Space', p.space?.name ?? ''],
          ['Bought', units(p.units, p.kind)], ['Left', p.status === 'active' ? `${units(p.left, p.kind)}, ${p.booked} of them booked` : ''],
          ['Last day', p.endsOn ? day(p.endsOn) : `${p.validDays} days after the payment`], ['Pay before', p.payBy ? dateTime(p.payBy) : ''],
          ['Price', rupees(p.totalPaise)], ['Given back', p.refundPaise ? rupees(p.refundPaise) : ''], ['Reason', p.cancelReason],
          ['What happened', p.entries.map((e) => `${dateTime(e.at)}: ${entryWords[e.kind]} ${units(Math.abs(e.units), p.kind)}${e.note ? ` (${noteOf(e.note)})` : ''}`).join('\n')],
        ]}
      />
      {p.canCancel && (
        <EndBox
          path={`/packs/${p.id}/cancel`} schema={packSchema} title="Cancel this pack" button="Cancel the pack" onDone={onChanged}
          note={`${p.status === 'active' ? `${rupees(p.cancelRefundPaise)} for ${units(p.left, p.kind)} goes back to the customer.` : 'Nothing was paid yet.'} The customer and the partner read the reason.`}
        />
      )}
      {p.status === 'active' && p.booked > 0 && <p className="border-t border-slate-200 pt-4 text-slate-500">Cancel the {p.kind === 'training' ? 'lessons' : 'days'} that are booked with this pack first. Then the pack can be cancelled.</p>}
    </Window>
  )
}
