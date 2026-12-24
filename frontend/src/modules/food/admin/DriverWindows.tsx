import { useCallback, useState } from 'react'
import { z } from 'zod'
import { driverSchema, type Decision } from '@shared/contracts/accounts'
import { documentSchema, type DocumentDto } from '@shared/contracts/food/documents'
import { deliveryPartnerOrdersSchema, type DeliveryPartnerDto } from '@shared/contracts/food/people'
import { box, Field, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, dateTime, rupees, useAction, words } from './parts'
import { AccountPill, Block, count, date, Facts, Initials, PageLink, RecentOrders } from './PersonParts'

type Props = { partner: DeliveryPartnerDto; onClose: () => void }
type DecideProps = Props & { onDone: () => Promise<void> }

const documentsSchema = z.array(documentSchema)
const documentsOf = (id: string) => api(`/documents?ownerKind=driver&driverId=${id}`, documentsSchema)
/** Partners are shared by every module, so the answer goes to the common address and not to the food API. */
const decide = (id: string, body: Decision) => adminSession.request(`/drivers/${id}/decision`, driverSchema, { method: 'POST', body })

const DocumentRow = ({ document: d }: { document: DocumentDto }) => (
  <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
    <div>
      <p className="font-medium text-slate-900">{d.typeName}</p>
      <p className="text-xs text-slate-500">
        {[d.number && `Number ${d.number}`, d.expiresOn && `Valid until ${date(d.expiresOn)}`, `Sent ${date(d.uploadedAt)}`].filter(Boolean).join(' · ')}
      </p>
      {d.rejectionReason && <p className="text-xs text-rose-600">{d.rejectionReason}</p>}
    </div>
    <Badge value={d.status} />
  </li>
)

/** Everything known about one partner. */
export function PartnerWindow({ partner: p, onClose }: Props) {
  const fetchMore = useCallback(async () => {
    const [orders, documents] = await Promise.all([
      api(`/people/delivery-partners/${p.accountId}/orders`, deliveryPartnerOrdersSchema),
      documentsOf(p.accountId),
    ])
    return { orders, documents }
  }, [p.accountId])
  const state = useLoad(fetchMore)
  return (
    <Window title="Delivery Partner Details" wide onClose={onClose}>
      <div className="flex items-center gap-4">
        <Initials name={p.name} className="size-16 text-lg" />
        <div className="space-y-1">
          <p className="text-lg font-bold text-slate-900">{p.name || 'No name yet'}</p>
          <div className="flex flex-wrap gap-2">
            <Badge value={p.status} />
            {!p.isActive && <AccountPill isActive={false} />}
          </div>
        </div>
      </div>
      <Facts
        facts={[
          ['Phone', p.phone],
          ['Email', p.email ?? 'Not given'],
          ['Applied', date(p.createdAt)],
          ['Vehicle type', words(p.vehicleType)],
          ['Vehicle number', p.vehicleNumber || 'Not given'],
          ['Availability', p.isOnline ? 'Online' : 'Offline'],
          ['Last seen', p.locatedAt ? dateTime(p.locatedAt) : 'Never'],
          ['Zone', p.zoneName ?? 'None'],
          ...(p.rejectionReason ? [['Rejection reason', p.rejectionReason] as [string, string]] : []),
        ]}
      />
      <Block title="Pocket Details" action={<PageLink slug="delivery-withdrawal">Open settlements</PageLink>}>
        <Facts
          facts={[
            ['Pocket balance', rupees(p.duePaise)],
            ['Cash in hand', rupees(p.owesPaise)],
            ['Total earning', rupees(p.tripPayPaise)],
            ['Cash collected', rupees(p.cashPaise)],
            ['Cash handed in', rupees(p.handedInPaise)],
            ['Total paid out', rupees(p.paidPaise)],
          ]}
        />
        <p className="text-xs text-slate-500">
          From {count(p.deliveries)} delivered food orders. A partner keeps the trip pay out of the cash they collect: what is left is cash in hand, and
          what is missing is the pocket balance.
        </p>
      </Block>
      <LoadState {...state}>
        {({ orders, documents }) => (
          <>
            <Block title="Documents" action={<PageLink slug="delivery-partners/documents">Open files and answer</PageLink>}>
              {documents.length ? (
                <ul className="space-y-2">
                  {documents.map((document) => (
                    <DocumentRow key={document.id} document={document} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No document was sent.</p>
              )}
            </Block>
            <Block title="Recent Orders">
              <RecentOrders orders={orders} />
            </Block>
          </>
        )}
      </LoadState>
    </Window>
  )
}

export function ApproveWindow({ partner, onClose, onDone }: DecideProps) {
  const fetchDocuments = useCallback(() => documentsOf(partner.accountId), [partner.accountId])
  const state = useLoad(fetchDocuments)
  const { run, busy, error } = useAction()
  const approve = () =>
    run(async () => {
      await decide(partner.accountId, { decision: 'approve' })
      await onDone()
    })
  return (
    <Window title="Approve Request" submit="Approve" isBlocked={busy} onClose={onClose} onSubmit={() => void approve()}>
      <p>
        Are you sure you want to approve {partner.name || partner.phone}? They can then go online and take orders in every module that uses delivery
        partners, not only Food.
      </p>
      <LoadState {...state}>
        {(documents) =>
          documents.length ? (
            <ul className="space-y-2">
              {documents.map((document) => (
                <DocumentRow key={document.id} document={document} />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">This partner has not sent any document.</p>
          )
        }
      </LoadState>
      <ActionError error={error} />
    </Window>
  )
}

/**
 * Turns an application down, or blocks a partner who was approved: it is the same answer.
 * Documents that are wrong can be turned away one by one, so the partner sends only those again.
 */
export function DenyWindow({ partner, onClose, onDone }: DecideProps) {
  const isBlock = partner.status === 'approved'
  const fetchDocuments = useCallback(() => documentsOf(partner.accountId), [partner.accountId])
  const state = useLoad(fetchDocuments)
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  /** The documents to send again, each with what is wrong. */
  const [wrong, setWrong] = useState<Record<string, string>>({})
  const picked = (state.data ?? []).filter((document) => wrong[document.id] !== undefined)
  const isReady = picked.every(({ id }) => (wrong[id] ?? '').trim().length >= 3) && (picked.length > 0 || reason.trim().length >= 3)

  const deny = () =>
    run(async () => {
      for (const { id, uploadedAt } of picked) {
        // `uploadedAt` says which file was looked at: the answer is refused if a new one was sent since.
        await api(`/documents/${id}/decision`, documentSchema, { method: 'POST', body: { decision: 'reject', reason: wrong[id], uploadedAt } })
      }
      const names = picked.map((document) => document.typeName).join(', ')
      const text = reason.trim().length >= 3 ? reason : `Please send again: ${names}`.slice(0, 300)
      await decide(partner.accountId, { decision: 'reject', reason: text })
      await onDone()
    })

  return (
    <Window
      title={isBlock ? 'Block Delivery Partner' : 'Deny Request'}
      submit={isBlock ? 'Block' : 'Deny'}
      isBlocked={busy || !isReady}
      onClose={onClose}
      onSubmit={() => void deny()}
    >
      <p>
        {isBlock
          ? `${partner.name || partner.phone} goes offline and cannot take new orders in any module. They move to the denied list, where you can approve them again.`
          : `Are you sure you want to deny the request of ${partner.name || partner.phone}?`}
      </p>
      {isBlock && (partner.openOrders > 0 || partner.owesPaise > 0) && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">
          {partner.openOrders > 0 && `Unfinished food orders that stay with them: ${count(partner.openOrders)}. `}
          {partner.owesPaise > 0 && `They hold ${rupees(partner.owesPaise)} of our cash.`}
        </p>
      )}
      <LoadState {...state}>
        {(documents) =>
          documents.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="font-medium text-slate-700">Documents to send again</legend>
              <p className="text-xs text-slate-500">Tick only the ones that are wrong. The partner sees the reason for each.</p>
              {documents.map(({ id, typeName }) => (
                <div key={id} className="rounded-xl border border-slate-200 px-4 py-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={wrong[id] !== undefined}
                      onChange={(e) =>
                        setWrong((now) => {
                          const next = { ...now }
                          if (e.target.checked) next[id] = ''
                          else delete next[id]
                          return next
                        })
                      }
                    />
                    {typeName}
                  </label>
                  {wrong[id] !== undefined && (
                    <input
                      autoFocus
                      aria-label={`What is wrong with ${typeName}`}
                      placeholder="What is wrong? Such as: the text is blurry"
                      maxLength={300}
                      value={wrong[id]}
                      onChange={(e) => setWrong((now) => ({ ...now, [id]: e.target.value }))}
                      className={`${box} mt-2`}
                    />
                  )}
                </div>
              ))}
            </fieldset>
          )
        }
      </LoadState>
      <Field label={picked.length ? 'Reason (optional)' : 'Reason *'} note="The delivery partner sees this reason.">
        <textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
