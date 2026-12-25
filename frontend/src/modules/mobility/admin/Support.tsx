import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { rentalQuoteSchema, rentalSchema, sosSchema, ticketSchema, ticketStatuses, type RentalDto, type TicketDto } from '@shared/contracts/mobility'
import { Section } from '../../../admin/ui'
import { ActionError, Badge, button, control, DataTable, dateTime, Field, rupees, smallButton, toPaise, Two, useAction, words } from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, mapLink } from './api'

/* ---------- Emergencies ---------- */

const fetchSos = () => api('/sos', z.array(sosSchema))
export function SosPage() {
  const state = useLoad(fetchSos)
  const { run, busy, error } = useAction()
  const handle = (id: string, status: 'acknowledged' | 'resolved') =>
    run(async () => {
      await api(`/sos/${id}`, sosSchema, { method: 'POST', body: { status } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(alerts) => (
        <>
          <ActionError error={error} />
          <DataTable
            columns={['Time', 'Person', 'Call first', 'Place', 'Status', 'Action']}
            tools={<button type="button" className={smallButton} onClick={() => void state.reload()}>Refresh</button>}
            rows={alerts.map((alert) => ({
              key: alert.id,
              search: `${alert.person.name} ${alert.person.phone}`,
              cells: [
                dateTime(alert.createdAt),
                <Two top={`${alert.person.name || 'No name'} (${alert.person.role})`} bottom={alert.person.phone} />,
                alert.contacts.map((one) => `${one.name} ${one.phone}`).join(', ') || 'Nobody saved',
                alert.location ? <a className="underline" href={mapLink(alert.location)} target="_blank" rel="noreferrer">Open on map</a> : 'Unknown',
                <Badge value={alert.status} />,
                alert.status !== 'resolved' && (
                  <span className="flex gap-2">
                    {alert.status === 'open' && <button type="button" disabled={busy} className={smallButton} onClick={() => void handle(alert.id, 'acknowledged')}>I am on it</button>}
                    <button type="button" disabled={busy} className={smallButton} onClick={() => void handle(alert.id, 'resolved')}>Resolved</button>
                  </span>
                ),
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

/* ---------- Tickets ---------- */

function Ticket({ ticket, onAnswered, onClose }: { ticket: TicketDto; onAnswered: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  async function answer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    const isSent = await run(async () => {
      await api(`/tickets/${ticket.id}/messages`, ticketSchema, { method: 'POST', body })
      await onAnswered()
    })
    if (isSent) form.reset()
  }
  return (
    <Section title={`${ticket.category}: ${ticket.person.name || ticket.person.phone}`} note={ticket.rideId ? `Ride ${ticket.rideId}` : 'No ride'}>
      <ul className="space-y-2 rounded-xl border border-neutral-200 p-4 text-sm">
        {ticket.messages.map((message) => (
          <li key={message.id} className={message.isStaff ? 'text-right' : ''}>
            <p>{message.text}</p>
            <p className="text-xs text-neutral-500">{message.isStaff ? 'Our team' : ticket.person.name || 'Customer'}, {dateTime(message.createdAt)}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={answer} className="flex flex-wrap items-end gap-3">
        <Field label="Answer"><textarea name="text" required rows={3} maxLength={2000} className={`${control} h-auto w-96 max-w-full py-2`} /></Field>
        <Field label="Then">
          <select name="status" defaultValue="in_progress" className={control}>
            {ticketStatuses.filter((status) => status !== 'open').map((status) => <option key={status} value={status}>{words(status)}</option>)}
          </select>
        </Field>
        <button type="submit" disabled={busy} className={button}>Send</button>
        <button type="button" className={smallButton} onClick={onClose}>Close</button>
      </form>
      <ActionError error={error} />
    </Section>
  )
}

const fetchTickets = () => api('/tickets', z.array(ticketSchema))
export function TicketsPage() {
  const state = useLoad(fetchTickets)
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {(tickets) => {
        const open = tickets.find((ticket) => ticket.id === openId)
        return (
          <>
            {open && <Ticket key={open.id} ticket={open} onAnswered={state.reload} onClose={() => setOpenId(undefined)} />}
            <DataTable
              columns={['Opened', 'Person', 'Topic', 'Last message', 'Status', 'Action']}
              rows={tickets.map((ticket) => ({
                key: ticket.id,
                search: `${ticket.person.name} ${ticket.person.phone} ${ticket.category}`,
                cells: [
                  dateTime(ticket.createdAt),
                  <Two top={`${ticket.person.name || 'No name'} (${ticket.person.role})`} bottom={ticket.person.phone} />,
                  ticket.category,
                  ticket.messages.at(-1)?.text.slice(0, 50),
                  <Badge value={ticket.status} />,
                  <button type="button" className={smallButton} onClick={() => setOpenId(ticket.id)}>Open</button>,
                ],
              }))}
            />
          </>
        )
      }}
    </LoadState>
  )
}

/* ---------- Rental at the store ---------- */

function RentalActions({ rental, busy, send }: { rental: RentalDto; busy: boolean; send: (path: string, body?: object) => Promise<boolean> }) {
  const { id, status } = rental
  const [isCancelling, setIsCancelling] = useState(false)
  const step = (event: FormEvent<HTMLFormElement>, body: (data: FormData) => object) => {
    event.preventDefault()
    void send(`/rentals/${id}/step`, body(new FormData(event.currentTarget)))
  }
  const small = `${control} h-8 w-32 text-xs`
  const isBefore = status === 'pending' || status === 'confirmed'
  return (
    <span className="flex flex-wrap items-center gap-2">
      {rental.duePaise > 0 && (
        <button type="button" disabled={busy} className={smallButton} onClick={() => void send(`/rentals/${id}/cash`)}>Took {rupees(rental.duePaise)} in cash</button>
      )}
      {status === 'pending' && <button type="button" disabled={busy} className={smallButton} onClick={() => void send(`/rentals/${id}/step`, { to: 'confirmed' })}>Confirm</button>}
      {status === 'confirmed' && (
        <form className="flex items-center gap-2" onSubmit={(e) => step(e, (data) => ({ to: 'handed_over', registrationNumber: data.get('plate'), meterStart: Number(data.get('meter')), isLicenceChecked: data.has('licence') }))}>
          <input name="plate" required aria-label="Number plate" placeholder="Number plate" className={small} />
          <input name="meter" required type="number" min={0} aria-label="Meter (km)" placeholder="Meter (km)" className={small} />
          <label className="flex items-center gap-1 text-xs"><input name="licence" type="checkbox" required /> Licence checked</label>
          <button type="submit" disabled={busy} className={smallButton}>Hand over</button>
        </form>
      )}
      {(status === 'handed_over' || status === 'end_requested') && (
        <form className="flex items-center gap-2" onSubmit={(e) => step(e, (data) => ({ to: 'completed', meterEnd: Number(data.get('meter')) }))}>
          <input name="meter" required type="number" min={rental.meterStart ?? 0} aria-label="Meter (km)" placeholder="Meter (km)" className={small} />
          <button type="submit" disabled={busy} className={smallButton}>Take back</button>
        </form>
      )}
      {isBefore && !isCancelling && <button type="button" className={smallButton} onClick={() => setIsCancelling(true)}>Cancel</button>}
      {isBefore && isCancelling && (
        <form className="flex items-center gap-2" onSubmit={(e) => step(e, (data) => ({ to: 'cancelled', reason: data.get('reason') }))}>
          <input name="reason" required minLength={3} aria-label="Reason" placeholder="Reason" className={small} />
          <button type="submit" disabled={busy} className={smallButton}>Cancel it</button>
        </form>
      )}
    </span>
  )
}

const fetchRentals = () => api('/rentals', z.array(rentalSchema))
export function RentalRequestsPage() {
  const state = useLoad(fetchRentals)
  const { run, busy, error } = useAction()
  const send = (path: string, body?: object) =>
    run(async () => {
      await api(path, rentalSchema, { method: 'POST', body: body ?? {} })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(rentals) => (
        <>
          <p className="text-xs text-neutral-500">Cancelling here gives everything back. The refund goes to the balance of the customer.</p>
          <ActionError error={error} />
          <DataTable
            columns={['Pickup', 'Customer', 'Vehicle', 'Package', 'Paid', 'Status', 'Action']}
            rows={rentals.map((rental) => ({
              key: rental.id,
              search: `${rental.customer.name} ${rental.customer.phone} ${rental.vehicle} ${rental.registrationNumber}`,
              cells: [
                <Two top={dateTime(rental.pickupAt)} bottom={`back ${dateTime(rental.returnAt)}`} />,
                <Two top={rental.customer.name || 'No name'} bottom={rental.customer.phone} />,
                <Two top={`${rental.vehicle} ${rental.registrationNumber}`} bottom={rental.store.name} />,
                <Two top={rental.package.label} bottom={rental.bill ? `Bill ${rupees(rental.bill.totalPaise)}` : `Expected ${rupees(rental.estimatePaise)}`} />,
                <Two top={rupees(rental.paidPaise)} bottom={rental.duePaise ? `${rupees(rental.duePaise)} open` : ''} />,
                <>
                  <Badge value={rental.status} />
                  {rental.location && <a className="block text-xs underline" href={mapLink(rental.location)} target="_blank" rel="noreferrer">Where the vehicle is</a>}
                </>,
                <RentalActions rental={rental} busy={busy} send={send} />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

const quotesSchema = z.array(rentalQuoteSchema)
const fetchQuotes = () => api('/rental-quotes', quotesSchema)
export function RentalQuotesPage() {
  const state = useLoad(fetchQuotes)
  const { run, busy, error } = useAction()
  const answer = (id: string, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const quotedPaise = toPaise(String(data.get('price') || 0))
    const body = { status: quotedPaise ? 'quoted' : 'closed', quotedPaise, note: data.get('note') }
    void run(async () => state.setData(await api(`/rental-quotes/${id}`, quotesSchema, { method: 'POST', body })))
  }
  return (
    <LoadState {...state}>
      {(quotes) => (
        <>
          <ActionError error={error} />
          <DataTable
            columns={['Asked', 'Customer', 'Needs', 'When', 'Status', 'Answer']}
            rows={quotes.map((quote) => ({
              key: quote.id,
              search: `${quote.customer.name} ${quote.customer.phone} ${quote.details}`,
              cells: [
                dateTime(quote.createdAt),
                <Two top={quote.customer.name || 'No name'} bottom={quote.customer.phone} />,
                <p className="max-w-80 whitespace-normal">{quote.details}</p>,
                <Two top={dateTime(quote.pickupAt)} bottom={`to ${dateTime(quote.returnAt)}`} />,
                <Two top={<Badge value={quote.status} />} bottom={quote.quotedPaise ? rupees(quote.quotedPaise) : ''} />,
                <form className="flex gap-2" onSubmit={(e) => answer(quote.id, e)}>
                  <input name="price" type="number" min={0} step={0.01} aria-label="Price (₹)" placeholder="Price (₹)" className={`${control} h-8 w-28 text-xs`} />
                  <input name="note" maxLength={500} aria-label="Note" placeholder="Note" className={`${control} h-8 w-40 text-xs`} />
                  <button type="submit" disabled={busy} title="Without a price the request is closed" className={smallButton}>Send</button>
                </form>,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}
