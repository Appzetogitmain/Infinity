import { useState } from 'react'
import { z } from 'zod'
import { needsRegistration, offerKindNames, ownedOfferSchema, type OwnedOfferDto } from '@shared/contracts/healthcare'
import { Decide, rupees, words } from '../../../admin/kit'
import { ActionError, Cell, Pill, PillTabs, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, approvalTones } from './api'

const fetchOffers = () => api('/offers', z.array(ownedOfferSchema))
type Tab = 'all' | OwnedOfferDto['status']

/** Care at home and check-up packages of the clinics. Patients see one after it is approved here. */
export function OffersPage() {
  const state = useLoad(fetchOffers)
  return <LoadState {...state}>{(offers) => <List offers={offers} onDone={state.reload} />}</LoadState>
}

function List({ offers, onDone }: { offers: OwnedOfferDto[]; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>(offers.some(({ status }) => status === 'pending') ? 'pending' : 'all')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()
  const query = search.trim().toLowerCase()
  const rows = offers
    .filter(({ status }) => tab === 'all' || status === tab)
    .filter(({ name, placeName, registrationNumber }) => `${name} ${placeName} ${registrationNumber}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = offers.find(({ id }) => id === openId)
  const tabs = (['pending', 'approved', 'rejected', 'all'] as const).map((value) => ({
    value, label: words(value), count: value === 'all' ? offers.length : offers.filter(({ status }) => status === value).length,
  }))
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      <Toolbar note="Nurses, physiotherapists and check-ups need a registration number. Check it before you approve.">
        <SearchBox label="Search by service, clinic or registration" value={search} onChange={setSearch} />
      </Toolbar>
      <TableCard columns={['Service', 'Kind', 'Clinic', 'Registration', 'Price', 'Status', 'Action']} isEmpty={!rows.length} empty="No services found" footer={pager}>
        {shown.map((offer) => (
          <tr key={offer.id}>
            <Cell className="font-semibold text-slate-900">{offer.name}</Cell>
            <Cell>{offerKindNames[offer.kind]}</Cell>
            <Cell>{offer.placeName}</Cell>
            <Cell>{offer.registrationNumber || (needsRegistration(offer.kind) ? 'Missing' : 'Not needed')}<br /><span className="text-xs text-slate-500">{offer.council}</span></Cell>
            <Cell>{rupees(offer.pricePaise)}</Cell>
            <Cell><Pill tone={approvalTones[offer.status]}>{words(offer.status)}</Pill></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(offer.id)}>Check</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.name} note={open.about} onClose={() => setOpenId(undefined)} wide>
          <dl className="grid gap-4 sm:grid-cols-2">
            {([
              ['Kind', offerKindNames[open.kind]],
              ['Clinic', open.placeName],
              ['Registration number', open.registrationNumber || 'Not given'],
              ['Registered by', open.council || 'Not given'],
              ['Price', `${rupees(open.pricePaise)}, ${open.minutes} minutes`],
              ['At the same time', `${open.capacity}`],
              ...(open.kind === 'checkup'
                ? ([['Tests', open.tests.join(', ')], ['Preparation', open.preparation || 'None']] as const)
                : ([['Comes up to', `${open.radiusKm} km, with ${open.travelMinutes} minutes for the way`]] as const)),
              ['Taking bookings', open.isActive ? 'Yes' : 'Switched off by the clinic'],
            ] as const).map(([name, value]) => <div key={name}><dt className="text-xs text-slate-500">{name}</dt><dd className="font-medium">{value}</dd></div>)}
          </dl>
          <div className="flex flex-wrap items-center gap-3">
            <Pill tone={approvalTones[open.status]}>{words(open.status)}</Pill>
            {open.rejectionReason && <span>{open.rejectionReason}</span>}
            <Decide
              busy={busy}
              isApproved={open.status === 'approved'}
              onDecide={(decision) =>
                void run(async () => {
                  await api(`/offers/${open.id}/decision`, ownedOfferSchema, { method: 'POST', body: decision })
                  await onDone()
                })
              }
            />
          </div>
          <ActionError error={error} />
        </Window>
      )}
    </div>
  )
}
