import { useCallback, useState } from 'react'
import { z } from 'zod'
import { messageSchema, rideSchema, type RideDto, type RideState } from '@shared/contracts/mobility'
import { Section } from '../../../admin/ui'
import { ActionError, Badge, button, control, DataTable, dateTime, rupees, smallButton, Two, useAction, words } from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, mapLink, serviceNames } from './api'

const PAGE = 100
const listSchema = z.array(rideSchema)
const live: RideState[] = ['searching', 'accepted', 'arriving', 'started', 'arrived']
const km = (meters: number) => `${(meters / 1000).toFixed(1)} km`

type Filter = { status?: RideState; service?: RideDto['service']; onlyLive?: boolean }

const Chat = ({ rideId }: { rideId: string }) => {
  const fetchChat = useCallback(() => api(`/rides/${rideId}/messages`, z.array(messageSchema)), [rideId])
  return (
    <LoadState {...useLoad(fetchChat)}>
      {(messages) =>
        messages.length ? (
          <ul className="space-y-1 text-sm">
            {messages.map((message) => (
              <li key={message.id}>
                <b>{message.sender || 'No name'}</b> <span className="text-xs text-neutral-500">{dateTime(message.createdAt)}</span>: {message.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">No messages.</p>
        )
      }
    </LoadState>
  )
}

/** The bill of a ride, line by line. Lines of 0 are left out. */
const billOf = (ride: RideDto): [string, number][] => [
  ['Base', ride.fare.basePaise], ['Distance', ride.fare.distancePaise], ['Time', ride.fare.timePaise], ['Tax', ride.fare.taxPaise],
  ['Platform fee', ride.fare.platformFeePaise], ['Rounding', ride.fare.roundOffPaise], ['Surge', ride.fare.surgePaise],
  ['Weight of the parcel', ride.fare.goodsPaise], ['Driver per day', ride.fare.driverAllowancePaise], ['Airport', ride.fare.airportPaise],
  ['Price chosen by the customer', ride.fare.offeredPaise],
  ['Waiting', ride.waitingPaise], ['Added price', ride.boostPaise], ['Tip', ride.tipPaise], [ride.insurance || 'Cover', ride.insurancePaise],
  ['Earlier cancellation', ride.duePaise], ['Promo code', -ride.discountPaise],
]

function Details({ ride, onClose, onChanged }: { ride: RideDto; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const [showsChat, setShowsChat] = useState(false)
  const isOpen = !['completed', 'cancelled'].includes(ride.status)
  const cancel = () =>
    run(async () => {
      await api(`/rides/${ride.id}/cancel`, rideSchema, { method: 'POST', body: { reason } })
      await onChanged()
      onClose()
    })
  return (
    <Section title={`${serviceNames[ride.service]} of ${ride.customer.name || ride.customer.phone}`} note={ride.id}>
      <div className="grid gap-6 rounded-xl border border-neutral-200 p-4 text-sm lg:grid-cols-3">
        <div className="space-y-2">
          <p><b>From</b> <a className="underline" href={mapLink(ride.pickup)} target="_blank" rel="noreferrer">{ride.pickup.address}</a></p>
          {ride.stops.map((stop, index) => <p key={index}><b>Stop</b> {stop.address}</p>)}
          <p><b>To</b> <a className="underline" href={mapLink(ride.drop)} target="_blank" rel="noreferrer">{ride.drop.address}</a></p>
          <p>{km(ride.distanceMeters)}, {ride.durationMinutes} min, {ride.vehicle}</p>
          <p><b>For</b> {dateTime(ride.scheduledFor)}</p>
          {ride.cancelledBy && <p><b>Cancelled by {ride.cancelledBy}</b> {ride.cancelReason}</p>}
        </div>
        <div className="space-y-2">
          <p><b>Customer</b> {ride.customer.name} {ride.customer.phone}</p>
          <p><b>Driver</b> {ride.driver ? `${ride.driver.name} ${ride.driver.phone} (${ride.driver.vehicleNumber})` : 'None yet'}</p>
          {ride.driver?.location && <a className="underline" href={mapLink(ride.driver.location)} target="_blank" rel="noreferrer">Where the driver is</a>}
          {ride.parcel && (
            <p>
              <b>Parcel</b> {ride.parcel.goods} {ride.parcel.weight}. From {ride.parcel.senderName} {ride.parcel.senderPhone} to{' '}
              {ride.parcel.receiverName} {ride.parcel.receiverPhone}. {words(ride.parcel.payer)} pays.
            </p>
          )}
          {ride.rating && <p><b>Rating</b> {ride.rating} of 5</p>}
        </div>
        <dl className="space-y-1">
          {billOf(ride).filter(([, paise]) => paise !== 0).map(([label, paise]) => (
            <div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd>{rupees(paise)}</dd></div>
          ))}
          {ride.status === 'cancelled' ? (
            <div className="flex justify-between gap-4 border-t pt-1 font-bold"><dt>Cancelled. Fee for the customer</dt><dd>{rupees(ride.cancelFeePaise)}</dd></div>
          ) : (
            <>
              <div className="flex justify-between gap-4 border-t pt-1 font-bold"><dt>Total ({ride.paymentMethod}, {ride.paymentStatus})</dt><dd>{rupees(ride.totalPaise)}</dd></div>
              <div className="flex justify-between gap-4"><dt>Driver earns</dt><dd>{rupees(ride.driverPaise ?? 0)}</dd></div>
            </>
          )}
        </dl>
      </div>
      {showsChat && <Chat rideId={ride.id} />}
      <ActionError error={error} />
      <div className="flex flex-wrap items-center gap-2">
        {isOpen && (
          <>
            <input aria-label="Reason" placeholder="Reason to cancel" value={reason} onChange={(e) => setReason(e.target.value)} className={control} />
            <button type="button" disabled={busy || reason.trim().length < 3} className={button} onClick={() => void cancel()}>Cancel this ride</button>
          </>
        )}
        {!showsChat && <button type="button" className={smallButton} title="Reading a chat is recorded" onClick={() => setShowsChat(true)}>Read the chat</button>}
        <button type="button" className={smallButton} onClick={onClose}>Close</button>
      </div>
    </Section>
  )
}

/** Rides, the newest first. Choosing one shows its bill, people and chat. */
const tripsPage = ({ status, service, onlyLive }: Filter) =>
  function TripsPage() {
    const [openId, setOpenId] = useState<string>()
    const more = useAction()
    const fetchPage = useCallback((before?: string) => {
      const query = new URLSearchParams({ limit: String(PAGE), ...(status ? { status } : {}), ...(service ? { service } : {}), ...(before ? { before } : {}) })
      return api(`/rides?${query}`, listSchema)
    }, [])
    const fetchFirst = useCallback(async () => {
      if (onlyLive) {
        const lists = await Promise.all(live.map((one) => api(`/rides?limit=${PAGE}&status=${one}`, listSchema)))
        return { rides: lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)), hasMore: false }
      }
      const rides = await fetchPage()
      return { rides, hasMore: rides.length === PAGE }
    }, [fetchPage])
    const state = useLoad(fetchFirst)
    const loadMore = async () => {
      const next = await fetchPage(state.data?.rides.at(-1)?.createdAt)
      state.setData((now) => ({ rides: [...(now?.rides ?? []), ...next], hasMore: next.length === PAGE }))
    }
    return (
      <LoadState {...state}>
        {({ rides, hasMore }) => {
          const open = rides.find((ride) => ride.id === openId)
          return (
            <>
              {open && <Details key={open.id} ride={open} onClose={() => setOpenId(undefined)} onChanged={state.reload} />}
              <DataTable
                columns={['Booked', 'Type', 'Customer', 'Driver', 'Trip', 'Total', 'Payment', 'Status', 'Action']}
                tools={<button type="button" className={smallButton} onClick={() => void state.reload()}>Refresh</button>}
                rows={rides.map((ride) => ({
                  key: ride.id,
                  search: `${ride.id} ${ride.customer.name} ${ride.customer.phone} ${ride.driver?.name} ${ride.driver?.phone} ${ride.pickup.address} ${ride.drop.address}`,
                  cells: [
                    dateTime(ride.createdAt),
                    <Two top={serviceNames[ride.service]} bottom={ride.vehicle} />,
                    <Two top={ride.customer.name || 'No name'} bottom={ride.customer.phone} />,
                    ride.driver ? <Two top={ride.driver.name} bottom={ride.driver.vehicleNumber} /> : 'None yet',
                    <Two top={ride.pickup.address.slice(0, 40)} bottom={`to ${ride.drop.address.slice(0, 40)}, ${km(ride.distanceMeters)}`} />,
                    rupees(ride.totalPaise),
                    <Two top={words(ride.paymentMethod)} bottom={words(ride.paymentStatus)} />,
                    <Badge value={ride.status} />,
                    <button type="button" className={smallButton} onClick={() => setOpenId(ride.id)}>Open</button>,
                  ],
                }))}
              />
              <ActionError error={more.error} />
              {hasMore && <button type="button" disabled={more.busy} className={smallButton} onClick={() => void more.run(loadMore)}>Load more</button>}
            </>
          )
        }}
      </LoadState>
    )
  }

export const AllTripsPage = tripsPage({})
export const OngoingTripsPage = tripsPage({ onlyLive: true })
export const ScheduledTripsPage = tripsPage({ status: 'scheduled' })
export const ParcelsPage = tripsPage({ service: 'parcel' })
export const OutstationTripsPage = tripsPage({ service: 'outstation' })
export const CancelledTripsPage = tripsPage({ status: 'cancelled' })
