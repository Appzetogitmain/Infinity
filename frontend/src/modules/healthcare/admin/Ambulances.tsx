import { useState } from 'react'
import { z } from 'zod'
import { ambulanceKindNames, ownedAmbulanceSchema, type OwnedAmbulanceDto } from '@shared/contracts/healthcare'
import { Decide, words } from '../../../admin/kit'
import { ActionError, Cell, Pill, PillTabs, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, approvalTones } from './api'

const fetchAmbulances = () => api('/ambulances', z.array(ownedAmbulanceSchema))
type Tab = 'all' | OwnedAmbulanceDto['status']

/** Ambulances of the clinics and hospitals. Patients see the number of one after it is approved here. */
export function AmbulancesPage() {
  const state = useLoad(fetchAmbulances)
  return <LoadState {...state}>{(ambulances) => <List ambulances={ambulances} onDone={state.reload} />}</LoadState>
}

function List({ ambulances, onDone }: { ambulances: OwnedAmbulanceDto[]; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>(ambulances.some(({ status }) => status === 'pending') ? 'pending' : 'all')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()
  const query = search.trim().toLowerCase()
  const rows = ambulances
    .filter(({ status }) => tab === 'all' || status === tab)
    .filter(({ phone, placeName, registrationNumber }) => `${phone} ${placeName} ${registrationNumber}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = ambulances.find(({ id }) => id === openId)
  const tabs = (['pending', 'approved', 'rejected', 'all'] as const).map((value) => ({
    value, label: words(value), count: value === 'all' ? ambulances.length : ambulances.filter(({ status }) => status === value).length,
  }))
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      <Toolbar note="Call the number yourself before you approve it. Patients call it in an emergency.">
        <SearchBox label="Search by phone, clinic or vehicle" value={search} onChange={setSearch} />
      </Toolbar>
      <TableCard columns={['Clinic', 'Kind', 'Phone', 'Vehicle', 'Hours', 'Status', 'Action']} isEmpty={!rows.length} empty="No ambulances found" footer={pager}>
        {shown.map((one) => (
          <tr key={one.id}>
            <Cell className="font-semibold text-slate-900">{one.placeName}</Cell>
            <Cell>{ambulanceKindNames[one.kind]}</Cell>
            <Cell>{one.phone}</Cell>
            <Cell>{one.registrationNumber}</Cell>
            <Cell>{one.isDayAndNight ? 'Day and night' : 'Opening hours'}</Cell>
            <Cell><Pill tone={approvalTones[one.status]}>{words(one.status)}</Pill></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(one.id)}>Check</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={`Ambulance of ${open.placeName}`} onClose={() => setOpenId(undefined)} wide>
          <dl className="grid gap-4 sm:grid-cols-2">
            {([
              ['Kind', ambulanceKindNames[open.kind]],
              ['Phone', open.phone],
              ['Registration number of the vehicle', open.registrationNumber],
              ['Comes', `${open.isDayAndNight ? 'Day and night' : 'During the opening hours'}, up to ${open.radiusKm} km`],
              ['Price in words', open.fareNote || 'Not given'],
              ['In service', open.isActive ? 'Yes' : 'Switched off by the clinic'],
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
                  await api(`/ambulances/${open.id}/decision`, ownedAmbulanceSchema, { method: 'POST', body: decision })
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
