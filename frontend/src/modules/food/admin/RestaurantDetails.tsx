import { useCallback, useState, type ReactNode } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { weekdays, type OwnedRestaurantDto } from '@shared/contracts/food'
import { requiredDocumentSchema, type RequiredDocumentDto } from '@shared/contracts/food/documents'
import { restaurantDetailsSchema } from '@shared/contracts/food/restaurants'
import { ActionError, box, button, Pill, plainButton, smallButton, StatCards, Thumb, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { accept, answerPaper, PaperAnswer, PaperDetails, sendPaper, StatusPill, ViewFile } from './documentParts'
import { api, dateTime, inForm } from './parts'
import { dayHours } from './RestaurantHours'
import { RestaurantStatus, shortId, Stars } from './restaurantParts'

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3 border-t border-slate-200 pt-5">
    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
    {children}
  </section>
)
const Facts = ({ facts }: { facts: [label: string, value: ReactNode][] }) => (
  <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {facts.map(([label, value]) => (
      <div key={label} className="min-w-0">
        <dt className="text-xs text-slate-500">{label}</dt>
        <dd className="text-sm font-medium break-words text-slate-900">{value || '—'}</dd>
      </div>
    ))}
  </dl>
)

/** Everything known about one restaurant, with its documents. */
export function DetailsWindow({ restaurant: r, zoneName, onClose, onApprove, onReject, onEdit }: {
  restaurant: OwnedRestaurantDto
  zoneName: string | undefined
  onClose: () => void
  onApprove: () => void
  onReject: () => void
  onEdit?: () => void
}) {
  const fetchDetails = useCallback(() => api(`/restaurants/${r.id}/details`, restaurantDetailsSchema), [r.id])
  const state = useLoad(fetchDetails)
  const photos = [r.logo, r.coverImage].filter(Boolean)
  return (
    <Window wide title="Restaurant Details" note={`ID #${shortId(r.id)}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-4">
        <Thumb src={r.logo || r.coverImage} name={r.name} className="size-20" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-2xl font-bold text-slate-900">{r.name}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Stars rating={r.rating} count={r.ratingCount} />
            <RestaurantStatus status={r.status} />
            {r.status === 'approved' && <Pill tone={r.isOpen ? 'green' : 'grey'}>{r.isOpen ? 'Open now' : r.isActive ? 'Closed now' : 'Switched off'}</Pill>}
            <Pill tone={r.isPureVeg ? 'green' : 'grey'}>{r.isPureVeg ? 'Pure veg' : 'Veg and non-veg'}</Pill>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {onEdit && (
            <button type="button" className={plainButton} onClick={onEdit}>
              Edit
            </button>
          )}
          {r.status === 'pending' && (
            <button type="button" className={plainButton} onClick={onReject}>
              Reject
            </button>
          )}
          {r.status !== 'approved' && (
            <button type="button" className={button} onClick={onApprove}>
              Approve
            </button>
          )}
        </div>
      </div>
      {r.rejectionReason && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Rejection reason: {r.rejectionReason}</p>
      )}
      {r.status === 'approved' && r.closedReason && <p className="text-xs text-slate-500">Customers read: {r.closedReason}</p>}

      <LoadState {...state}>
        {({ owner, ownerRestaurants, items, orders, delivered }) => (
          <>
            <StatCards
              stats={[
                { label: 'Dishes', value: items },
                { label: 'Orders', value: orders },
                { label: 'Delivered', value: delivered },
                { label: 'Restaurants of this owner', value: ownerRestaurants },
              ]}
            />
            <Group title="Owner Information">
              <Facts
                facts={[
                  ['Owner name', r.ownerName],
                  ['Signs in with', owner.phone],
                  ['Email', owner.email],
                  ['Account', owner.isActive ? 'Active' : 'Blocked'],
                ]}
              />
            </Group>
          </>
        )}
      </LoadState>

      <Group title="Location & Contact">
        <Facts
          facts={[
            ['Address', [r.addressLine, r.area, r.city, r.state, r.pincode].filter(Boolean).join(', ')],
            ['Restaurant phone', r.phone],
            ['Zone', zoneName ?? 'Outside every active zone'],
            [
              'Place',
              <a key="map" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline" href={`https://www.google.com/maps?q=${r.location.latitude},${r.location.longitude}`}>
                {r.location.latitude.toFixed(5)}, {r.location.longitude.toFixed(5)}
              </a>,
            ],
            ['Delivers up to', r.serviceRadiusKm ? `${r.serviceRadiusKm} km` : 'The limit of the platform'],
          ]}
        />
      </Group>

      <Group title="Timings & Menu">
        <Facts
          facts={[
            ['Cuisines', r.cuisines.join(', ')],
            ['Preparation time', `${r.prepMinutes} minutes`],
            ['Menu prices', r.priceIncludesGst ? 'Include GST' : 'GST is added'],
            ['Taking orders', r.isAcceptingOrders ? 'Yes' : 'Switched off by the owner'],
            ['Commission', `${inForm(r.commissionBps)}%`],
            ['Joined', dateTime(r.createdAt)],
          ]}
        />
        <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {weekdays.map((day) => (
            <li key={day} className="flex justify-between gap-3">
              <span className="text-slate-500">{day}</span>
              <span className="font-medium text-slate-900">{dayHours(r.openingHours, day)}</span>
            </li>
          ))}
        </ul>
        {r.description && <p className="text-sm text-slate-600">{r.description}</p>}
      </Group>

      <Group title="Photos">
        {photos.length ? (
          <div className="flex flex-wrap gap-3">
            {photos.map((photo) => (
              <a key={photo} href={photoUrl(photo)} target="_blank" rel="noreferrer">
                <img src={photoUrl(photo)} alt="" className="h-28 w-44 rounded-xl border border-slate-200 object-cover" />
              </a>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No photos yet.</p>
        )}
      </Group>

      <Group title="Registration Information">
        <Facts
          facts={[
            ['FSSAI number', r.fssaiNumber],
            ['GST number', r.gstNumber || 'Not registered'],
          ]}
        />
      </Group>
      <Group title="Registration Documents">
        <Papers restaurantId={r.id} />
      </Group>
    </Window>
  )
}

/* ---------- Documents ---------- */

const papersSchema = z.array(requiredDocumentSchema)

function Papers({ restaurantId }: { restaurantId: string }) {
  const fetchPapers = useCallback(() => api(`/restaurants/${restaurantId}/documents`, papersSchema), [restaurantId])
  const state = useLoad(fetchPapers)
  const { run, busy, error } = useAction()
  /** The document a file is being chosen for. */
  const [sending, setSending] = useState<string>()

  const answer = (document: NonNullable<RequiredDocumentDto['document']>, decision: Decision) =>
    run(async () => {
      try {
        await answerPaper(document, decision)
      } finally {
        await state.reload()
      }
    })
  return (
    <LoadState {...state}>
      {(papers) => (
        <div className="space-y-3">
          <ActionError error={error} />
          {!papers.length && <p className="text-sm text-slate-500">No document is asked for. Choose them on the Sign-up Documents page.</p>}
          {papers.map(({ document, ...type }) => (
            <div key={type.typeId} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {type.name} {type.isRequired && <span className="text-xs font-normal text-slate-500">(required)</span>}
                  </p>
                  {document ? (
                    <p className="text-xs text-slate-500">Sent {dateTime(document.uploadedAt)}</p>
                  ) : (
                    <p className="text-xs text-amber-700">Not sent yet</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {document && <StatusPill status={document.status} />}
                  {document && <ViewFile paper={document} />}
                  <button type="button" className={smallButton} onClick={() => setSending(sending === type.typeId ? undefined : type.typeId)}>
                    {document ? 'Replace' : 'Upload'}
                  </button>
                </div>
              </div>
              {document?.rejectionReason && <p className="text-xs text-rose-600">Reason: {document.rejectionReason}</p>}
              {document && (
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <PaperDetails paper={document} />
                  <PaperAnswer status={document.status} busy={busy} onAnswer={(decision) => void answer(document, decision)} />
                </div>
              )}
              {sending === type.typeId && (
                <SendPaper
                  restaurantId={restaurantId}
                  type={type}
                  onSent={async () => {
                    setSending(undefined)
                    await state.reload()
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </LoadState>
  )
}

/** Sends a paper for the restaurant. It has no <form>, because it stands inside a window. */
function SendPaper({ restaurantId, type, onSent }: { restaurantId: string; type: Omit<RequiredDocumentDto, 'document'>; onSent: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [number, setNumber] = useState('')
  const [expiresOn, setExpiresOn] = useState('')
  const [file, setFile] = useState<File>()
  const isMissing = !file || (type.askNumber && !number.trim()) || (type.askExpiry && !expiresOn)
  return (
    <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
      <label className="space-y-1 text-xs font-medium text-slate-600">
        {type.numberLabel || `${type.name} number`} {!type.askNumber && '(optional)'}
        <input maxLength={40} value={number} onChange={(e) => setNumber(e.target.value)} className={`${box} py-2`} />
      </label>
      <label className="space-y-1 text-xs font-medium text-slate-600">
        Valid until {!type.askExpiry && '(optional)'}
        <input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={`${box} py-2`} />
      </label>
      <label className="space-y-1 text-xs font-medium text-slate-600">
        File, up to 5 MB
        <input type="file" accept={type.allowedKinds.map((kind) => accept[kind]).join(',')} onChange={(e) => setFile(e.target.files?.[0])} className={`${box} py-2 text-xs`} />
      </label>
      <div className="space-y-2 sm:col-span-3">
        <ActionError error={error} />
        <button
          type="button"
          disabled={busy || isMissing}
          className={button}
          onClick={() =>
            void run(async () => {
              if (!file) return
              await sendPaper(restaurantId, { typeId: type.typeId, number: number.trim(), expiresOn }, file)
              await onSent()
            })
          }
        >
          {busy ? 'Sending…' : 'Send document'}
        </button>
      </div>
    </div>
  )
}
