import { useEffect, useState, type ReactNode } from 'react'
import { BellRing, CalendarDays, Clock, Eye, Pencil, Percent, Star, Users } from 'lucide-react'
import { z } from 'zod'
import {
  adminDiningSchema, adminTableBookingSchema, diningSettingsSchema, type AdminDiningChanges, type AdminDiningDto, type AdminTableBookingDto, type AnswerDining, type DiningState,
} from '@shared/contracts/food/dining'
import {
  ActionError, box, button, Cell, control, Field, IconButton, Pill, PillTabs, plainButton, rowButton, SearchBox, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window,
  type Tone,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, inForm, Note, rupees, toBps, Two } from './parts'

/* Eating at the restaurant: who takes table bookings, the bookings with their bills, and what guests said. */

const placesSchema = z.array(adminDiningSchema)
const bookingsSchema = z.array(adminTableBookingSchema)
const fetchPlaces = () => api('/dining', placesSchema)
const fetchBookings = () => api('/dining/bookings', bookingsSchema)
const fetchSettings = () => api('/dining/settings', diningSettingsSchema)
/** The server sends at most this many rows. */
const MOST_ROWS = 500

const percent = (bps: number) => `${bps / 100}%`
/** "21:30" → "9:30 PM" */
function clock12(time: string) {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}
const isFilled = (row: AdminDiningDto) => row.openTime !== '' && row.closeTime !== '' && row.seats > 0

type Option = readonly [value: string, label: string]
const Filter = ({ label, value, options, onChange }: { label: string; value: string; options: readonly Option[]; onChange: (value: string) => void }) => (
  <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={control}>
    <option value="">{label}</option>
    {options.map(([id, name]) => (
      <option key={id} value={id}>
        {name}
      </option>
    ))}
  </select>
)

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="text-xs font-semibold text-slate-500 uppercase">{label}</p>
    <div className="mt-1 font-medium break-words text-slate-900">{children}</div>
  </div>
)

const Rating = ({ value, count }: { value: number; count?: number }) => (
  <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
    <Star className="size-4 fill-amber-400 text-amber-400" /> {value ? value.toFixed(1) : 'New'}
    {count ? <span className="text-xs font-normal text-slate-500">({count})</span> : null}
  </span>
)

/* ---------- Dining List ---------- */

const Settlement = ({ row }: { row: AdminDiningDto }) => {
  const [text, tone]: [string, Tone] =
    row.settlementPaise > 0
      ? [`We owe ${rupees(row.settlementPaise)}`, 'amber']
      : row.settlementPaise < 0
        ? [`It owes us ${rupees(-row.settlementPaise)}`, 'blue']
        : ['Nothing', 'grey']
  return <Two top={<Pill tone={tone}>{text}</Pill>} bottom={`${row.paidBills} paid ${row.paidBills === 1 ? 'bill' : 'bills'}`} />
}

function PlaceWindow({ row, onClose }: { row: AdminDiningDto; onClose: () => void }) {
  const photos = [...(row.coverImage ? [row.coverImage] : []), ...row.foodPhotos, ...row.placePhotos]
  const strip = (images: string[]) => (
    <div className="flex flex-wrap gap-2">
      {images.map((image) => (
        <a key={image} href={photoUrl(image)} target="_blank" rel="noreferrer">
          <img src={photoUrl(image)} alt="" className="size-20 rounded-xl border border-slate-200 object-cover" />
        </a>
      ))}
    </div>
  )
  return (
    <Window title={row.name} note={row.area} onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-4">
        <Fact label="Seats">{row.seats || '—'}</Fact>
        <Fact label="Timings">{row.openTime && row.closeTime ? `${clock12(row.openTime)} – ${clock12(row.closeTime)}` : '—'}</Fact>
        <Fact label="Owner's switch">{row.isEnabled ? 'On' : 'Off'}</Fact>
      </div>
      <Fact label="About">{row.about || 'Nothing written yet.'}</Fact>
      <Fact label="Facilities">
        {row.amenities.length ? (
          <div className="flex flex-wrap gap-2">
            {row.amenities.map((name) => (
              <Pill key={name}>{name}</Pill>
            ))}
          </div>
        ) : (
          'None chosen yet.'
        )}
      </Fact>
      <Fact label={`Photos (${photos.length})`}>{photos.length ? strip(photos) : 'None yet.'}</Fact>
      <Fact label={`Menu card (${row.menuPhotos.length})`}>{row.menuPhotos.length ? strip(row.menuPhotos) : 'None yet.'}</Fact>
      <Note>The owner fills these in, in the Vendor app under Dining.</Note>
    </Window>
  )
}

function EditWindow({ row, onSaved, onClose }: { row: AdminDiningDto; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [seats, setSeats] = useState(row.seats ? String(row.seats) : '')
  const [openTime, setOpen] = useState(row.openTime)
  const [closeTime, setClose] = useState(row.closeTime)
  const [commission, setCommission] = useState(row.ownCommissionBps === null ? '' : inForm(row.ownCommissionBps))
  const save = () =>
    void run(async () => {
      // A field that is still empty is left as it is, so the commission can be set before the owner is ready.
      const body: AdminDiningChanges = {
        ...(seats && { seats: Number(seats) }),
        ...(openTime && { openTime }),
        ...(closeTime && { closeTime }),
        commissionBps: commission === '' ? null : toBps(commission),
      }
      await api(`/dining/${row.restaurantId}`, adminDiningSchema, { method: 'PATCH', body })
      await onSaved()
      onClose()
    })
  return (
    <Window title={`Dining at ${row.name}`} note="Photos, menu and facilities are changed by the owner in the Vendor app." onClose={onClose} onSubmit={save} isBlocked={busy}>
      <Field label="Seats">
        <input type="number" min={1} max={2000} required={row.seats > 0} value={seats} onChange={(e) => setSeats(e.target.value)} className={box} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Opens">
          <input type="time" required={row.openTime !== ''} value={openTime} onChange={(e) => setOpen(e.target.value)} className={box} />
        </Field>
        <Field label="Closes">
          <input type="time" required={row.closeTime !== ''} value={closeTime} onChange={(e) => setClose(e.target.value)} className={box} />
        </Field>
      </div>
      <Field label="Commission on dining bills (%)" note="On the total bill, with GST. Empty: the same as for its delivered orders. Counts for new bookings only.">
        <input type="number" min={0} max={100} step={0.01} value={commission} onChange={(e) => setCommission(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/** The restaurants that ask for dining. Approving one asks for our commission, refusing one asks for the reason. */
function RequestsWindow({ rows, onAnswered, onClose }: { rows: AdminDiningDto[]; onAnswered: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [chosen, setChosen] = useState<{ row: AdminDiningDto; to: AnswerDining['to'] }>()
  const [commission, setCommission] = useState('')
  const [reason, setReason] = useState('')

  if (!chosen) {
    const choose = (row: AdminDiningDto, to: AnswerDining['to']) => {
      setChosen({ row, to })
      setCommission('')
      setReason('')
    }
    return (
      <Window title="Dining requests" note="Restaurants that want to take table bookings." onClose={onClose} wide>
        {rows.length === 0 && <p className="py-10 text-center text-slate-500">No request is waiting.</p>}
        {rows.map((row) => (
          <div key={row.restaurantId} className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 p-4">
            <Thumb src={row.image} name={row.name} />
            <div className="min-w-48 flex-1">
              <Two top={row.name} bottom={[row.area, row.phone].filter(Boolean).join(' · ')} />
              {row.requestedAt && <p className="mt-1 text-xs text-slate-500">Asked {dateTime(row.requestedAt)}</p>}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => choose(row, 'rejected')} className={`${rowButton} bg-rose-600`}>
                Reject
              </button>
              <button type="button" onClick={() => choose(row, 'approved')} className={`${rowButton} bg-emerald-600`}>
                Approve
              </button>
            </div>
          </div>
        ))}
      </Window>
    )
  }

  const { row, to } = chosen
  const back = () => setChosen(undefined)
  const send = () =>
    void run(async () => {
      const body: AnswerDining = to === 'approved' ? { to, commissionBps: toBps(commission) } : { to, reason: reason.trim() }
      await api(`/dining/${row.restaurantId}/answer`, adminDiningSchema, { method: 'POST', body })
      await onAnswered()
      back()
    })
  return to === 'approved' ? (
    <Window title={`Approve dining for ${row.name}`} note="Dining opens in its Vendor app at once." onClose={back} onSubmit={send} submit="Approve" isBlocked={busy || commission === ''}>
      <Field label="Our commission (%)" note={`On the total bill of every table, with GST. For delivered orders this restaurant pays ${percent(row.commissionBps)}.`}>
        <input autoFocus type="number" min={0} max={100} step={0.01} required value={commission} onChange={(e) => setCommission(e.target.value)} className={box} />
      </Field>
      {commission !== '' && <Note>From a bill of ₹1,000 we get {rupees(Number(commission) * 1_000)} and the restaurant {rupees(100_000 - Number(commission) * 1_000)}.</Note>}
      <ActionError error={error} />
    </Window>
  ) : (
    <Window title={`Reject the request of ${row.name}?`} note="The restaurant can ask again." onClose={back} onSubmit={send} submit="Reject" isBlocked={busy || reason.trim().length < 3}>
      <Field label="Reason the restaurant sees">
        <textarea autoFocus rows={3} maxLength={200} required value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/** One GST for the bills of every restaurant. */
function GstWindow({ gstBps, onSaved, onClose }: { gstBps: number; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [gst, setGst] = useState(inForm(gstBps))
  const save = () =>
    void run(async () => {
      await api('/dining/settings', diningSettingsSchema, { method: 'PUT', body: { gstBps: toBps(gst) } })
      await onSaved()
      onClose()
    })
  return (
    <Window title="GST on dining bills" note="The same for every restaurant. The restaurant cannot change it." onClose={onClose} onSubmit={save} isBlocked={busy || gst === ''}>
      <Field label="GST (%)" note="Added to the total of the dishes. Counts for bills made or changed from now on.">
        <input autoFocus type="number" min={0} max={100} step={0.01} required value={gst} onChange={(e) => setGst(e.target.value)} className={box} />
      </Field>
      {gst !== '' && <Note>For dishes of ₹1,000 the customer pays {rupees(100_000 + Number(gst) * 1_000)}.</Note>}
      <ActionError error={error} />
    </Window>
  )
}

const REFRESH_MS = 10_000
/** New requests, bookings and payments show without opening the page again. */
function useRefresh(reload: () => Promise<void>) {
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void reload()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [reload])
}

const placeStates = [['live', 'Shown in the app'], ['owner', 'Switched off by the owner'], ['paused', 'Paused by us']] as const
const placeState = (row: AdminDiningDto) => (!row.isAllowed ? 'paused' : row.isEnabled ? 'live' : 'owner')
const settlements = [['owe', 'We owe'], ['owed', 'Owes us'], ['none', 'Nothing open']] as const
const settlementOf = (row: AdminDiningDto) => (row.settlementPaise > 0 ? 'owe' : row.settlementPaise < 0 ? 'owed' : 'none')

export function DiningListPage() {
  const state = useLoad(fetchPlaces)
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [settlement, setSettlement] = useState('')
  const [open, setOpen] = useState<{ id: string; show: 'view' | 'edit' }>()
  const [isAsking, setAsking] = useState(false)
  const settings = useLoad(fetchSettings)
  const [isTaxing, setTaxing] = useState(false)
  const { reload } = state
  useRefresh(reload)
  const requests = (state.data ?? []).filter((row) => row.access === 'requested').sort((a, b) => (a.requestedAt ?? '').localeCompare(b.requestedAt ?? ''))
  const places = (state.data ?? []).filter((row) => row.access === 'approved')
  const wanted = query.trim().toLowerCase()
  const found = places.filter(
    (row) =>
      `${row.name} ${row.area}`.toLowerCase().includes(wanted) && (!status || placeState(row) === status) && (!settlement || settlementOf(row) === settlement)
  )
  const { shown, pager } = usePager(found)
  const chosen = state.data?.find((row) => row.restaurantId === open?.id)
  const close = () => setOpen(undefined)
  const allow = (row: AdminDiningDto, isAllowed: boolean) =>
    void run(async () => {
      await api(`/dining/${row.restaurantId}`, adminDiningSchema, { method: 'PATCH', body: { isAllowed } })
      await state.reload()
    })

  return (
    <div className="space-y-6">
      <Toolbar note="Restaurants that take table bookings, with what they earned from bills.">
        <button type="button" onClick={() => setAsking(true)} className={requests.length ? button : plainButton}>
          <BellRing className="size-4" /> Dining requests{requests.length > 0 && <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-blue-700">{requests.length}</span>}
        </button>
        <button type="button" disabled={!settings.data} onClick={() => setTaxing(true)} className={plainButton}>
          <Percent className="size-4" /> GST on bills{settings.data && `: ${percent(settings.data.gstBps)}`}
        </button>
        <SearchBox value={query} onChange={setQuery} label="Search restaurant or area" />
        <Filter label="All states" value={status} onChange={setStatus} options={placeStates} />
        <Filter label="All settlements" value={settlement} onChange={setSettlement} options={settlements} />
      </Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {() => (
          <>
            <TableCard
              columns={['Restaurant', 'Seats', 'Dining Timings', 'Performance', 'App Status', 'Commission', 'Settlement', 'Actions']}
              isEmpty={!found.length}
              empty="No restaurant found"
              emptyNote={places.length ? 'Nothing matches your filters.' : 'A restaurant shows here once you approve its request. Open "Dining requests" above.'}
              footer={pager}
            >
              {shown.map((row) => (
                <tr key={row.restaurantId} className="hover:bg-slate-50/80">
                  <Cell>
                    <div className="flex items-center gap-3">
                      <Thumb src={row.image} name={row.name} />
                      <Two top={row.name} bottom={row.area} />
                    </div>
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {row.seats || '—'}
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {row.openTime && row.closeTime ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="size-4 text-slate-400" /> {clock12(row.openTime)} – {clock12(row.closeTime)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    <Two top={<Rating value={row.rating} count={row.ratingCount} />} bottom={`${row.bookings} ${row.bookings === 1 ? 'booking' : 'bookings'}`} />
                  </Cell>
                  <Cell>
                    <Switch on={row.isAllowed} label={`Show ${row.name} in Dining`} disabled={busy} onChange={(on) => allow(row, on)} />
                    {row.isAllowed && !row.isEnabled && <p className="mt-1 text-xs whitespace-nowrap text-slate-500">{isFilled(row) ? 'Off by the owner' : 'Not filled in yet'}</p>}
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    <Two top={percent(row.commissionBps)} bottom={row.ownCommissionBps === null ? 'As for orders' : 'For dining only'} />
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    <Settlement row={row} />
                  </Cell>
                  <Cell>
                    <div className="flex items-center gap-1">
                      <IconButton icon={Eye} tone="grey" label={`View ${row.name}`} onClick={() => setOpen({ id: row.restaurantId, show: 'view' })} />
                      <IconButton icon={Pencil} label={`Edit ${row.name}`} onClick={() => setOpen({ id: row.restaurantId, show: 'edit' })} />
                    </div>
                  </Cell>
                </tr>
              ))}
            </TableCard>
            <Note>
              Settlement is the restaurant's share of bills paid in the app, less our commission on bills it was paid itself, since the start. The
              same money is part of its balance under Restaurant Settlements, where it is paid out.
            </Note>
          </>
        )}
      </LoadState>
      {isTaxing && settings.data && <GstWindow gstBps={settings.data.gstBps} onSaved={settings.reload} onClose={() => setTaxing(false)} />}
      {isAsking && <RequestsWindow rows={requests} onAnswered={reload} onClose={() => setAsking(false)} />}
      {chosen && open?.show === 'view' && <PlaceWindow row={chosen} onClose={close} />}
      {chosen && open?.show === 'edit' && <EditWindow row={chosen} onSaved={state.reload} onClose={close} />}
    </div>
  )
}

/* ---------- Dining Book ---------- */

const states: Record<DiningState, [label: string, tone: Tone]> = {
  confirmed: ['Confirmed', 'blue'],
  billed: ['Bill sent', 'amber'],
  cancelled_by_customer: ['Cancelled by customer', 'red'],
  cancelled_by_restaurant: ['Cancelled by restaurant', 'red'],
  no_show: ['Did not come', 'grey'],
}
const stateOf = (row: AdminTableBookingDto) => (row.payment === 'paid' ? 'completed' : row.status)
const stateOptions: Option[] = [['completed', 'Completed'], ...Object.entries(states).map(([id, [label]]) => [id, label] as const)]
const StatusPill = ({ row }: { row: AdminTableBookingDto }) => {
  const [label, tone] = row.payment === 'paid' ? (['Completed', 'green'] as const) : states[row.status]
  return <Pill tone={tone}>{label}</Pill>
}
/** Dinner starts at five in India, and goes on after midnight. */
const mealOf = (iso: string) => {
  const hour = Number(new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', timeZone: 'Asia/Kolkata' }).slice(0, 2))
  return hour >= 5 && hour < 17 ? 'Lunch' : 'Dinner'
}
const paymentNames = { online: 'Online', wallet: 'From the wallet', cash: 'At the restaurant', '': '' } as const
const paymentOf = (row: AdminTableBookingDto) => (row.payment === 'paid' ? row.paymentMethod : row.payment)
const paymentOptions = [['online', 'Paid online'], ['wallet', 'Paid from the wallet'], ['cash', 'Paid at the restaurant'], ['due', 'Not paid yet'], ['none', 'No bill yet']] as const

export function DiningBookPage() {
  const state = useLoad(fetchBookings)
  useRefresh(state.reload)
  const [query, setQuery] = useState('')
  const [restaurant, setRestaurant] = useState('')
  const [meal, setMeal] = useState('')
  const [payment, setPayment] = useState('')
  const [status, setStatus] = useState('')
  const wanted = query.trim().toLowerCase()
  const found = (state.data ?? []).filter(
    (row) =>
      `${row.number} ${row.customer.name} ${row.customer.phone} ${row.restaurant.name}`.toLowerCase().includes(wanted) &&
      (!restaurant || row.restaurant.id === restaurant) &&
      (!meal || mealOf(row.startsAt) === meal) &&
      (!payment || paymentOf(row) === payment) &&
      (!status || stateOf(row) === status)
  )
  const { shown, pager } = usePager(found)
  const restaurants = [...new Map((state.data ?? []).map((row) => [row.restaurant.id, row.restaurant.name]))].sort(([, a], [, b]) => a.localeCompare(b))

  return (
    <div className="space-y-6">
      <Toolbar note="Every table customers booked, with its bill.">
        <SearchBox value={query} onChange={setQuery} label="Search number, customer or restaurant" />
        <Filter label="All restaurants" value={restaurant} onChange={setRestaurant} options={restaurants} />
        <Filter label="Lunch and dinner" value={meal} onChange={setMeal} options={[['Lunch', 'Lunch'], ['Dinner', 'Dinner']]} />
        <Filter label="All payments" value={payment} onChange={setPayment} options={paymentOptions} />
        <Filter label="All states" value={status} onChange={setStatus} options={stateOptions} />
      </Toolbar>
      <LoadState {...state}>
        {(rows) => (
          <>
            <TableCard
              columns={['Dining Number', 'Customer', 'Restaurant', 'Date & Slot', 'Billed Amount', 'Payment', 'Commission Split', 'Status']}
              isEmpty={!found.length}
              empty="No booking found"
              emptyNote={rows.length ? 'Nothing matches your filters.' : 'A booking shows here as soon as a customer asks for a table.'}
              footer={pager}
            >
              {shown.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <Cell className="whitespace-nowrap">
                    <Two top={row.number} bottom={`Asked ${new Date(row.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`} />
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    <Two top={row.customer.name} bottom={row.customer.phone} />
                  </Cell>
                  <Cell className="font-medium">{row.restaurant.name}</Cell>
                  <Cell className="whitespace-nowrap">
                    <Two
                      top={
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="size-4 text-slate-400" /> {dateTime(row.startsAt)}
                        </span>
                      }
                      bottom={
                        <span className="inline-flex items-center gap-1.5">
                          {mealOf(row.startsAt)} · <Users className="size-3.5" /> {row.guests}
                        </span>
                      }
                    />
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {row.bill ? <Two top={rupees(row.bill.totalPaise)} bottom={row.bill.gstPaise ? `with ${rupees(row.bill.gstPaise)} GST` : 'without GST'} /> : '—'}
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {row.payment === 'paid' ? (
                      <Two top={paymentNames[row.paymentMethod]} bottom={<Pill tone="green">Paid</Pill>} />
                    ) : row.payment === 'due' ? (
                      <Pill tone="amber">Not paid yet</Pill>
                    ) : (
                      '—'
                    )}
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {row.commissionPaise !== null && row.restaurantPaise !== null ? (
                      <Two top={`Admin ${rupees(row.commissionPaise)}`} bottom={`Restaurant ${rupees(row.restaurantPaise)}`} />
                    ) : (
                      <span className="text-slate-500">{percent(row.commissionBps)}</span>
                    )}
                  </Cell>
                  <Cell>
                    <StatusPill row={row} />
                    {row.reason && <p className="mt-1 max-w-48 text-xs text-slate-500">{row.reason}</p>}
                  </Cell>
                </tr>
              ))}
            </TableCard>
            {rows.length === MOST_ROWS && <Note>Only the newest {MOST_ROWS} bookings are shown.</Note>}
          </>
        )}
      </LoadState>
    </div>
  )
}

/* ---------- Dining Reviews ---------- */

type Reviewed = AdminTableBookingDto & { review: NonNullable<AdminTableBookingDto['review']> }
const isReviewed = (row: AdminTableBookingDto): row is Reviewed => row.review !== null
const levels = {
  all: ['All', () => true],
  top: ['5 · Top rated', (stars: number) => stars === 5],
  good: ['4 · Good', (stars: number) => stars === 4],
  low: ['1 to 3 · Needs attention', (stars: number) => stars <= 3],
} as const satisfies Record<string, readonly [string, (stars: number) => boolean]>
type Level = keyof typeof levels

export function DiningReviewsPage() {
  const state = useLoad(fetchBookings)
  useRefresh(state.reload)
  const { run, busy, error } = useAction()
  const [level, setLevel] = useState<Level>('all')
  const [query, setQuery] = useState('')
  const all = (state.data ?? []).filter(isReviewed).sort((a, b) => b.review.createdAt.localeCompare(a.review.createdAt))
  const wanted = query.trim().toLowerCase()
  const found = all.filter(
    (row) => levels[level][1](row.review.rating) && `${row.number} ${row.customer.name} ${row.restaurant.name} ${row.review.comment}`.toLowerCase().includes(wanted)
  )
  const { shown, pager } = usePager(found)
  const setHidden = (row: Reviewed, isHidden: boolean) =>
    void run(async () => {
      await api(`/dining/bookings/${row.id}/review-hidden`, adminTableBookingSchema, { method: 'PUT', body: { isHidden } })
      await state.reload()
    })

  return (
    <div className="space-y-6">
      <PillTabs
        value={level}
        onChange={setLevel}
        tabs={(Object.keys(levels) as Level[]).map((value) => ({
          value,
          label: `${levels[value][0]} (${all.filter((row) => levels[value][1](row.review.rating)).length})`,
        }))}
      />
      <Toolbar note="What guests said after paying their bill.">
        <SearchBox value={query} onChange={setQuery} label="Search guest, restaurant or words" />
      </Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {() => (
          <>
            <TableCard
              columns={['Dining Ref', 'Customer', 'Restaurant', 'Date & Time', 'Rating & Review', 'Visibility']}
              isEmpty={!found.length}
              empty="No review found"
              emptyNote={all.length ? 'Nothing matches your filters.' : 'A guest can rate a visit once the bill is paid.'}
              footer={pager}
            >
              {shown.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <Cell className="whitespace-nowrap">
                    <Two top={row.number} bottom={row.bill && rupees(row.bill.totalPaise)} />
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    <Two top={row.customer.name} bottom={row.customer.phone} />
                  </Cell>
                  <Cell className="font-medium">{row.restaurant.name}</Cell>
                  <Cell className="whitespace-nowrap">{dateTime(row.review.createdAt)}</Cell>
                  <Cell className="max-w-md">
                    <Rating value={row.review.rating} />
                    <p className={`mt-1 break-words ${row.review.comment ? '' : 'text-slate-400 italic'}`}>{row.review.comment || 'Rated without a comment.'}</p>
                  </Cell>
                  <Cell>
                    <Switch on={!row.review.isHidden} label={`Show the review of ${row.customer.name}`} disabled={busy} onChange={(on) => setHidden(row, !on)} />
                  </Cell>
                </tr>
              ))}
            </TableCard>
            <Note>Customers see the average of the visible reviews as the dining rating of a restaurant. The words are not shown to them yet.</Note>
          </>
        )}
      </LoadState>
    </div>
  )
}
