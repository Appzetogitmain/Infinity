import { useState } from 'react'
import { z } from 'zod'
import { ownedDoctorSchema, specialtyNames, type OwnedDoctorDto } from '@shared/contracts/healthcare'
import { Decide, rupees, words } from '../../../admin/kit'
import { ActionError, Cell, Pill, PillTabs, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, approvalTones } from './api'

const fetchDoctors = () => api('/doctors', z.array(ownedDoctorSchema))
type Tab = 'all' | OwnedDoctorDto['status']

export function DoctorsPage() {
  const state = useLoad(fetchDoctors)
  return <LoadState {...state}>{(doctors) => <List doctors={doctors} onDone={state.reload} />}</LoadState>
}

function List({ doctors, onDone }: { doctors: OwnedDoctorDto[]; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>(doctors.some(({ status }) => status === 'pending') ? 'pending' : 'all')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const { run, busy, error } = useAction()
  const query = search.trim().toLowerCase()
  const rows = doctors
    .filter(({ status }) => tab === 'all' || status === tab)
    .filter(({ name, placeName, registrationNumber }) => `${name} ${placeName} ${registrationNumber}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  const open = doctors.find(({ id }) => id === openId)
  const tabs = (['pending', 'approved', 'rejected', 'all'] as const).map((value) => ({
    value, label: words(value), count: value === 'all' ? doctors.length : doctors.filter(({ status }) => status === value).length,
  }))
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      <Toolbar note="Check the registration number with the council before you approve. Patients see only approved doctors.">
        <SearchBox label="Search by doctor, clinic or registration" value={search} onChange={setSearch} />
      </Toolbar>
      <TableCard columns={['Doctor', 'Clinic', 'Specialties', 'Registration', 'Fee', 'Status', 'Action']} isEmpty={!rows.length} empty="No doctors found" footer={pager}>
        {shown.map((doctor) => (
          <tr key={doctor.id}>
            <Cell><div className="flex items-center gap-3"><Thumb src={doctor.photo} name={doctor.name} /><span className="font-semibold text-slate-900">{doctor.name}</span></div></Cell>
            <Cell>{doctor.placeName}</Cell>
            <Cell>{doctor.specialties.map((one) => specialtyNames[one]).join(', ')}</Cell>
            <Cell>{doctor.registrationNumber}<br /><span className="text-xs text-slate-500">{doctor.council}</span></Cell>
            <Cell>{rupees(doctor.feePaise)}</Cell>
            <Cell><Pill tone={approvalTones[doctor.status]}>{words(doctor.status)}</Pill></Cell>
            <Cell><button type="button" className={smallButton} onClick={() => setOpenId(doctor.id)}>Check</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && (
        <Window title={open.name} note={open.about} onClose={() => setOpenId(undefined)} wide>
          <dl className="grid gap-4 sm:grid-cols-2">
            {([
              ['Registration number', open.registrationNumber],
              ['Council', open.council],
              ['Qualification', open.qualification],
              ['Experience', `${open.experienceYears} years`],
              ['Specialties', open.specialties.map((one) => specialtyNames[one]).join(', ')],
              ['Languages', open.languages.join(', ') || 'Not given'],
              ['Clinic', open.placeName],
              ['Appointment', `${rupees(open.feePaise)}, ${open.minutes} minutes`],
              ['Online consultation', open.onlineModes.length ? `${open.onlineModes.map(words).join(' and ')}, ${rupees(open.onlineFeePaise)}` : 'No'],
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
                  await api(`/doctors/${open.id}/decision`, ownedDoctorSchema, { method: 'POST', body: decision })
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
