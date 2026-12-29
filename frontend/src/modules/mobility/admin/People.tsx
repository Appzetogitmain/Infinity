import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { passengerSchema, reviewSchema } from '@shared/contracts/mobility'
import { walletSchema } from '@shared/contracts/payments'
import { Section } from '../../../admin/ui'
import {
  ActionError, button, control, DataTable, dateTime, Field, rupees, smallButton, toPaise, Two, useAction, words,
} from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

/* ---------- Drivers ---------- */

/** Balance and history of one person, and cash that was handed in. */
export function Wallet({
  person, onClose, onChanged, addLabel = 'Cash received (+)', note = 'Below zero is what a driver owes from cash rides',
}: {
  person: { id: string; name: string }
  onClose: () => void
  onChanged: () => Promise<unknown>
  addLabel?: string
  note?: string
}) {
  const { id } = person
  const fetchWallet = useCallback(() => adminSession.request(`/wallets/${id}`, walletSchema), [id])
  const state = useLoad(fetchWallet)
  const { run, busy, error } = useAction()
  // The same key until it worked, so a second try never books the money twice.
  const [key, setKey] = useState(() => crypto.randomUUID())
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const amountPaise = toPaise(String(data.get('amount'))) * (data.get('direction') === 'take' ? -1 : 1)
    const saved = await run(async () => {
      const body = { amountPaise, note: data.get('note') }
      state.setData(await adminSession.request(`/wallets/${id}/adjustments`, walletSchema, { method: 'POST', body, headers: { 'Idempotency-Key': key } }))
      setKey(crypto.randomUUID())
      await onChanged()
    })
    if (saved) form.reset()
  }
  return (
    <Section title={`Balance of ${person.name || 'this person'}`} note={note}>
      <LoadState {...state}>
        {(wallet) => (
          <>
            <p className="text-2xl font-bold">{rupees(wallet.balancePaise)}</p>
            <form onSubmit={add} className="flex flex-wrap items-end gap-3">
              <Field label="Change">
                <select name="direction" className={control}>
                  <option value="add">{addLabel}</option>
                  <option value="take">Take off (−)</option>
                </select>
              </Field>
              <Field label="Amount (₹)"><input name="amount" type="number" required min={0.01} step={0.01} className={control} /></Field>
              <Field label="Reason"><input name="note" required minLength={3} maxLength={200} className={control} /></Field>
              <button type="submit" disabled={busy} className={button}>Save</button>
              <button type="button" className={smallButton} onClick={onClose}>Close</button>
            </form>
            <ActionError error={error} />
            <DataTable
              columns={['Date', 'What', 'Amount', 'Note']}
              rows={wallet.entries.map((entry) => ({
                key: entry.id, search: `${entry.kind} ${entry.note}`,
                cells: [dateTime(entry.createdAt), words(entry.kind.replaceAll('.', ' ')), rupees(entry.amountPaise), entry.note],
              }))}
            />
          </>
        )}
      </LoadState>
    </Section>
  )
}

const fetchReviews = () => api('/reviews', z.array(reviewSchema))
export function RatingsPage() {
  return (
    <LoadState {...useLoad(fetchReviews)}>
      {(reviews) => (
        <DataTable
          columns={['Date', 'Driver', 'Customer', 'Rating', 'Review']}
          rows={reviews.map((one) => ({
            key: one.rideId, search: `${one.driver} ${one.customer} ${one.review}`,
            cells: [dateTime(one.createdAt), one.driver, one.customer, `${one.rating} of 5`, one.review],
          }))}
        />
      )}
    </LoadState>
  )
}

/* ---------- Passengers ---------- */

const fetchPassengers = () => api('/passengers', z.array(passengerSchema))
export function PassengersPage() {
  const state = useLoad(fetchPassengers)
  const [open, setOpen] = useState<{ id: string; name: string }>()
  return (
    <LoadState {...state}>
      {(passengers) => (
        <>
          {open && <Wallet key={open.id} person={open} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
          <DataTable
            columns={['Passenger', 'Rides', 'Cancelled', 'Spent', 'Owes', 'Balance', 'Last ride', 'Action']}
            rows={passengers.map((one) => ({
              key: one.id, search: `${one.name} ${one.phone}`,
              cells: [
                <Two top={one.name || 'No name'} bottom={one.phone} />, one.rides, one.cancelled, rupees(one.spentPaise), rupees(one.duePaise),
                rupees(one.balancePaise), dateTime(one.lastRideAt),
                <button type="button" className={smallButton} onClick={() => setOpen(one)}>Balance</button>,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

/* ---------- Withdrawals ---------- */
