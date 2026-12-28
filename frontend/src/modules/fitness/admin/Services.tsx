import { useCallback, useState } from 'react'
import { Check, Percent, X } from 'lucide-react'
import { z } from 'zod'
import { adminServiceSchema, couponInputSchema, couponSchema, packageSchema, reportSchema, serviceNames, type AdminServiceDto, type CouponDto, type PackageDto } from '@shared/contracts/fitness/services'
import { ActionError, AddButton, box, control, ExportButton, Field, IconButton, PillTabs, smallButton, StatCards, Switch, TableCard, Cell, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { BadgeIndianRupee, ClipboardList, DoorOpen, Percent as Rate, RotateCcw, Users } from 'lucide-react'
import { addDays, today } from '../vendor/model'
import { api, AskWindow, day, inForm, List, rupees, StatusPill, toBps, toPaise, Two } from './parts'

/* ---------- Services of the venues ---------- */

type Row = AdminServiceDto & { id: string }
const fetchServices = async (): Promise<Row[]> => (await api('/services', z.array(adminServiceSchema))).map((one) => ({ ...one, id: `${one.venue.id}:${one.service}` }))
type Tab = AdminServiceDto['approvalStatus']

/** Each of the 16 services a venue asks for. Customers see it once it is approved and set up. */
export function ServicesPage() {
  const state = useLoad(fetchServices)
  const [tab, setTab] = useState<Tab>('pending')
  const [open, setOpen] = useState<{ action: 'approve' | 'reject' | 'rate'; row: Row }>()
  const answer = async ({ venue, service }: Row, isApproved: boolean, reason = '') => {
    await api(`/venues/${venue.id}/services/${service}/answer`, adminServiceSchema, { method: 'POST', body: { isApproved, reason } })
    await state.reload()
  }
  return (
    <LoadState {...state}>
      {(services) => {
        const of = (status: Tab) => services.filter((one) => one.approvalStatus === status)
        return (
          <div className="space-y-6">
            <PillTabs value={tab} onChange={setTab} tabs={(['pending', 'approved', 'rejected'] as const).map((value) => ({ value, label: { approved: 'Approved', pending: 'Pending', rejected: 'Rejected' }[value], count: of(value).length }))} />
            <List
              key={tab}
              rows={of(tab)}
              columns={['Service', 'Venue', 'Owner', 'Commission', 'State', 'Status', { label: 'Action', className: 'text-right' }]}
              label="Search by service, venue or owner"
              note="A venue that is approved brings the services it asked for. Those it adds later come here one by one."
              empty="No services here"
              words={(one) => `${serviceNames[one.service]} ${one.venue.name} ${one.venue.ownerName} ${one.venue.phone}`}
              cells={(one) => [
                <span key="s" className="font-semibold text-slate-900">{serviceNames[one.service]}</span>, <Two key="v" top={one.venue.name} bottom={one.venue.city} />, <Two key="o" top={one.venue.ownerName} bottom={one.venue.phone} />,
                one.commissionBps === null ? 'As the venue' : `${inForm(one.commissionBps)}%`, one.isOn ? 'On' : 'Switched off by the owner',
                <div key="st"><StatusPill value={one.approvalStatus} />{one.rejectionReason && <p className="mt-1 max-w-60 text-xs text-rose-600">{one.rejectionReason}</p>}</div>,
                <div key="a" className="flex justify-end gap-1">
                  <IconButton icon={Percent} label={`Commission of ${serviceNames[one.service]}, ${one.venue.name}`} onClick={() => setOpen({ action: 'rate', row: one })} />
                  {one.approvalStatus !== 'approved' && <IconButton icon={Check} label={`Approve ${serviceNames[one.service]}, ${one.venue.name}`} onClick={() => setOpen({ action: 'approve', row: one })} />}
                  {one.approvalStatus !== 'rejected' && <IconButton icon={X} tone="red" label={`Reject ${serviceNames[one.service]}, ${one.venue.name}`} onClick={() => setOpen({ action: 'reject', row: one })} />}
                </div>,
              ]}
            />
            {open?.action === 'approve' && <AskWindow title={`Approve ${serviceNames[open.row.service]}?`} note={`${open.row.venue.name} can sell it as soon as it is set up.`} submit="Approve" onClose={() => setOpen(undefined)} onSend={() => answer(open.row, true)} />}
            {open?.action === 'reject' && <AskWindow asks title={`Reject ${serviceNames[open.row.service]}?`} note="New sales stop at once. What customers already bought stays. The owner reads this reason." submit="Reject" onClose={() => setOpen(undefined)} onSend={(reason) => answer(open.row, false, reason)} />}
            {open?.action === 'rate' && <RateWindow row={open.row} onClose={() => setOpen(undefined)} onSaved={state.reload} />}
          </div>
        )
      }}
    </LoadState>
  )
}

function RateWindow({ row, onClose, onSaved }: { row: Row; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [percent, setPercent] = useState(row.commissionBps === null ? '' : inForm(row.commissionBps))
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/venues/${row.venue.id}/services/${row.service}/commission`, adminServiceSchema, { method: 'PUT', body: { commissionBps: percent === '' ? null : toBps(percent) } })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title="Commission of this service" note={`${serviceNames[row.service]}, ${row.venue.name}`} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <Field label="Commission (%)" note="Leave it empty to use the rate of the venue. Earlier sales keep their rate.">
        <input autoFocus type="number" min={0} max={100} step={0.01} value={percent} onChange={(e) => setPercent(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- Packages ---------- */

const fetchPackages = () => api('/packages', z.array(packageSchema))
export function PackagesPage() {
  const state = useLoad(fetchPackages)
  const [ending, setEnding] = useState<PackageDto>()
  return (
    <LoadState {...state}>
      {(packages) => (
        <>
          <List
            rows={packages}
            columns={['Customer', 'Package', 'Venue', 'Used', 'Valid', 'Paid', 'Refund', 'Status', { label: 'Action', className: 'text-right' }]}
            label="Search by customer, phone, package or venue"
            note="Packages, class packs, trials and places in batches. The newest 300."
            empty="No packages yet"
            words={(one) => `${one.customer.name} ${one.customer.phone} ${one.name} ${one.venue.name}`}
            cells={(one) => [
              <Two key="c" top={one.customer.name} bottom={one.customer.phone} />, <Two key="n" top={one.name} bottom={serviceNames[one.service]} />, <Two key="v" top={one.venue.name} bottom={one.venue.area || one.venue.city} />,
              one.batchId ? `${one.sessions} dates` : `${one.used} of ${one.sessions}`, `${day(one.startDay)} to ${day(one.endDay)}`, `${rupees(one.totalPaise)}${one.paymentStatus === 'offline' ? ' at the desk' : ''}`, one.refundPaise ? rupees(one.refundPaise) : '—',
              <StatusPill key="s" value={one.status} />,
              <div key="a" className="text-right">{one.status === 'active' && <button type="button" className={smallButton} onClick={() => setEnding(one)}>End</button>}</div>,
            ]}
          />
          {ending && (
            <AskWindow
              asks
              title={`End "${ending.name}" of ${ending.customer.name}?`}
              note="Booked sessions are cancelled, and what was not used goes to the customer's Infinity balance. Money paid at the desk is given back by the venue."
              submit="End and Refund"
              onClose={() => setEnding(undefined)}
              onSend={async (reason) => {
                await api(`/packages/${ending.id}/end`, packageSchema, { method: 'POST', body: { reason } })
                await state.reload()
              }}
            />
          )}
        </>
      )}
    </LoadState>
  )
}

/* ---------- Coupons of Infinity ---------- */

const fetchCoupons = () => api('/coupons', z.array(couponSchema))
export function CouponsPage() {
  const state = useLoad(fetchCoupons)
  const { run, busy, error } = useAction()
  const [isNew, setIsNew] = useState(false)
  const toggle = ({ id, ...one }: CouponDto, isActive: boolean) =>
    void run(async () => {
      await api(`/coupons/${id}`, couponSchema, { method: 'PUT', body: { ...one, isActive } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(coupons) => (
        <div className="space-y-6">
          <ActionError error={error} />
          <List
            rows={coupons}
            columns={['Code', 'Discount', 'From price', 'Valid', 'Used', 'Active']}
            label="Search by code"
            note="For every venue. Infinity pays the discount: the venue still gets its full price. Coupons that a venue makes are in the Vendor app."
            empty="No coupons yet"
            tools={<AddButton label="Add coupon" onClick={() => setIsNew(true)} />}
            words={({ code }) => code}
            cells={(one) => [
              <span key="c" className="font-semibold text-slate-900">{one.code}</span>, one.percentBps ? `${inForm(one.percentBps)}%${one.amountPaise ? `, at most ${rupees(one.amountPaise)}` : ''}` : rupees(one.amountPaise), one.minimumPaise ? rupees(one.minimumPaise) : 'Any',
              `${day(one.fromDay)} to ${day(one.toDay)}`, `${one.used} of ${one.maxUses}`, <Switch key="s" on={one.isActive} label={`${one.code} can be used`} disabled={busy} onChange={(on) => toggle(one, on)} />,
            ]}
          />
          {isNew && <CouponWindow onClose={() => setIsNew(false)} onSaved={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function CouponWindow({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState({ amount: '', code: '', fromDay: today(), maxUses: '100', minimum: '', percent: '', toDay: addDays(today(), 30) })
  const [problem, setProblem] = useState('')
  const input = (key: keyof typeof form, type: 'text' | 'number' | 'date' = 'text') => <input type={type} min={0} step={type === 'number' ? 0.01 : undefined} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={box} />
  const save = async () => {
    const checked = couponInputSchema.safeParse({
      amountPaise: toPaise(form.amount || '0'), code: form.code, fromDay: form.fromDay, maxUses: Number(form.maxUses), minimumPaise: toPaise(form.minimum || '0'), percentBps: toBps(form.percent || '0'), toDay: form.toDay,
    })
    setProblem(checked.success ? '' : checked.error.issues[0]!.message)
    if (!checked.success) return
    const isSaved = await run(async () => {
      await api('/coupons', couponSchema, { method: 'POST', body: checked.data })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title="Add Coupon" note="Infinity pays the discount" onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Add'} isBlocked={busy || !form.code}>
      <Field label="Code">{input('code')}</Field>
      <Field label="Percent off" note="Leave it empty for a fixed amount.">{input('percent', 'number')}</Field>
      <Field label="Amount off, or the most a percentage gives (₹)">{input('amount', 'number')}</Field>
      <Field label="Only from this price (₹)">{input('minimum', 'number')}</Field>
      <Field label="First day">{input('fromDay', 'date')}</Field>
      <Field label="Last day">{input('toDay', 'date')}</Field>
      <Field label="How often in all">{input('maxUses', 'number')}</Field>
      <ActionError error={problem || error} />
    </Window>
  )
}

/* ---------- Reports ---------- */

type Load = (path: string) => Promise<z.infer<typeof reportSchema>>
const loadAll: Load = (path) => api(path, reportSchema)
/** Sales, attendance, occupancy and renewals between two days, also as a file for a spreadsheet. */
export function ReportsPage({ load = loadAll }: { load?: Load }) {
  const [range, setRange] = useState({ from: addDays(today(), -29), to: today() })
  const read = useCallback(() => load(`/report?from=${range.from}&to=${range.to}`), [load, range])
  const state = useLoad(read)
  const download = (days: z.infer<typeof reportSchema>['days']) => {
    const lines = [['Day', 'Online (Rs)', 'At the desk (Rs)', 'Visits'], ...days.map((one) => [one.day, one.onlinePaise / 100, one.offlinePaise / 100, one.visits])]
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([lines.map((line) => line.join(',')).join('\n')], { type: 'text/csv' }))
    link.download = `fitness-${range.from}-${range.to}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }
  const pick = (key: 'from' | 'to', label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      {label}
      <input type="date" required value={range[key]} onChange={(e) => { if (e.target.value) setRange({ ...range, [key]: e.target.value }) }} className={control} />
    </label>
  )
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        {pick('from', 'From')}
        {pick('to', 'To')}
        <ExportButton disabled={!state.data} onClick={() => state.data && download(state.data.days)} />
      </div>
      <LoadState {...state}>
        {(data) => (
          <div className="space-y-6">
            <p className="text-sm text-slate-500">Sales on the day they were made, bookings on the day of the class.</p>
            <StatCards
              stats={[
                { label: 'Sold online', value: rupees(data.onlinePaise), note: `${rupees(data.refundPaise)} given back`, icon: BadgeIndianRupee, tone: 'green' },
                { label: 'Sold at the desk', value: rupees(data.offlinePaise), note: 'Taken by the venues', icon: BadgeIndianRupee, tone: 'blue' },
                { label: 'Bookings', value: data.bookings, note: `${data.cancelled} cancelled, ${data.noShows} did not come`, icon: ClipboardList, tone: 'violet' },
                { label: 'Visits', value: data.visits, note: 'Checked in', icon: DoorOpen, tone: 'blue' },
                { label: 'Places filled', value: `${data.occupancyBps / 100}%`, note: 'Of all places in classes', icon: Rate, tone: 'amber' },
                { label: 'New members', value: data.newMembers, note: 'First membership at a venue', icon: Users, tone: 'green' },
                { label: 'Renewals', value: data.renewals, note: 'Were a member there before', icon: RotateCcw, tone: 'violet' },
              ]}
            />
            <TableCard columns={['Service', 'Sold', 'Amount']} isEmpty={!data.services.length} empty="Nothing sold in this time">
              {data.services.map((one) => (
                <tr key={one.service}>
                  <Cell>{one.service}</Cell>
                  <Cell>{one.bookings}</Cell>
                  <Cell>{rupees(one.paise)}</Cell>
                </tr>
              ))}
            </TableCard>
          </div>
        )}
      </LoadState>
    </div>
  )
}
