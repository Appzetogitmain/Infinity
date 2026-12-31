import { useCallback, useState } from 'react'
import { AlarmClock, CircleHelp, Eye, IndianRupee } from 'lucide-react'
import { z } from 'zod'
import { claimDecisions, problemNames } from '@shared/contracts/laundry'
import { adminClaimSchema, type AdminClaim } from '@shared/contracts/laundry/admin'
import { inForm, rupees, toPaise, words } from '../../../admin/kit'
import { ActionError, box, button, Cell, Field, IconButton, Pill, PillTabs, plainButton, SearchBox, StatCards, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { photoUrl } from '../../../shell/session'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'
import { OrderWindow } from './Orders'

const listSchema = z.array(adminClaimSchema)
/** What was copied at the moment of the report. Older copies can miss a part, so nothing here is required. */
const snapshotSchema = z.object({
  bags: z.array(z.object({ code: z.string(), holder: z.string(), isMissing: z.boolean().default(false) })).default([]), handovers: z.array(z.object({ at: z.string(), bagCodes: z.array(z.string()), from: z.string(), proof: z.string(), to: z.string() })).default([]),
  items: z.array(z.object({ condition: z.string().default(''), id: z.string(), missing: z.number().default(0), name: z.string(), packed: z.number().default(0), photos: z.array(z.string()).default([]), received: z.number().default(0), returned: z.number().default(0), tag: z.string().default('') })).default([]),
  status: z.string().default(''), work: z.array(z.object({ at: z.string(), itemId: z.string(), note: z.string().default(''), to: z.string() })).default([]),
})
const decisionNames: Record<(typeof claimDecisions)[number], string> = { compensation: 'Pay compensation (more than was paid is possible)', correction: 'It was corrected', refund: 'Give money back', rejected: 'Not accepted, with the reason', return: 'Bring the item to the customer', rewash: 'Do it again free of charge (makes a new order)' }

export function ClaimsPage() {
  const [group, setGroup] = useState<'open' | 'closed'>('open')
  const state = useLoad(useCallback(() => api(`/claims?group=${group}`, listSchema), [group]))
  return (
    <div className="space-y-6">
      <PillTabs value={group} onChange={setGroup} tabs={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Decided' }]} />
      <LoadState {...state}>{(claims) => <List claims={claims} onChanged={state.reload} />}</LoadState>
    </div>
  )
}

function List({ claims, onChanged }: { claims: AdminClaim[]; onChanged: () => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string>()
  const query = search.trim().toLowerCase()
  const rows = claims.filter((claim) => `${claim.number} ${claim.orderNumber} ${claim.shopName} ${claim.customer.name} ${claim.customer.phone}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows)
  const open = claims.find(({ id }) => id === openId)
  return (
    <div className="space-y-6">
      <StatCards stats={[{ label: 'Complaints in this list', value: claims.length, icon: CircleHelp }, { label: 'Nobody has taken', value: claims.filter(({ status }) => status === 'open').length, icon: Eye, tone: 'red' }, { label: 'Answer is late', value: claims.filter(({ isLate }) => isLate).length, icon: AlarmClock, tone: 'amber' }, { label: 'Given back', value: rupees(claims.reduce((sum, one) => sum + one.refundPaise, 0)), icon: IndianRupee, tone: 'green' }]} />
      <Toolbar note="Take a case, look at what was recorded, then decide. A missing record is no proof against the customer or the shop."><SearchBox label="Case, order, shop or customer" value={search} onChange={setSearch} /></Toolbar>
      <TableCard columns={['SI', 'Case', 'Problem', 'Customer', 'Shop', 'Next answer', 'Status', 'Action']} isEmpty={!rows.length} empty="No Data Found" emptyNote="No complaints here" footer={pager}>
        {shown.map((claim, i) => (
          <tr key={claim.id} className="hover:bg-slate-50/80">
            <Cell>{start + i + 1}</Cell>
            <Cell className="font-semibold text-slate-900">{claim.number}<br /><span className="text-xs font-normal text-slate-500">#{claim.orderNumber}, {when(claim.createdAt)}</span></Cell><Cell>{problemNames[claim.problem]}</Cell><Cell>{claim.customer.name}<br /><span className="text-xs text-slate-500">{claim.customer.phone}</span></Cell><Cell>{claim.shopName}</Cell>
            <Cell className={claim.isLate ? 'font-semibold text-rose-700' : ''}>{['open', 'checking'].includes(claim.status) ? when(claim.nextUpdateAt) : '-'}</Cell>
            <Cell><Pill tone={claim.status === 'open' ? 'red' : claim.status === 'checking' ? 'amber' : 'green'}>{words(claim.status)}</Pill>{claim.isMine && <><br /><span className="text-xs text-slate-500">Yours</span></>}</Cell>
            <Cell><IconButton icon={Eye} label={`Open case ${claim.number}`} onClick={() => setOpenId(claim.id)} /></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Details key={`${open.id}-${open.status}`} claim={open} onClose={() => setOpenId(undefined)} onChanged={onChanged} />}
    </div>
  )
}

function Details({ claim, onClose, onChanged }: { claim: AdminClaim; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [decision, setDecision] = useState<(typeof claimDecisions)[number] | ''>('')
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState<'shop' | 'infinity'>('shop')
  const [note, setNote] = useState('')
  const [isOrderOpen, setOrderOpen] = useState(false)
  const seen = snapshotSchema.safeParse(claim.snapshot).data
  const isOpen = claim.status === 'open' || claim.status === 'checking'
  const isMoney = decision === 'refund' || decision === 'compensation'
  const send = (path: string, body: object = {}) => run(async () => { await api(`/claims/${claim.id}${path}`, listSchema, { method: 'POST', body }); await onChanged() })
  if (isOrderOpen) return <OrderWindow id={claim.orderId} onClose={() => setOrderOpen(false)} />
  return (
    <Window title={`Case ${claim.number}`} note={`${problemNames[claim.problem]} · order #${claim.orderNumber} · ${claim.shopName}`} onClose={onClose} wide>
      <p className="text-base text-slate-900">{claim.details}</p>
      {claim.photos.length > 0 && <div className="flex flex-wrap gap-2">{claim.photos.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt="Photo of the customer" className="size-24 rounded-xl object-cover" /></a>)}</div>}
      <p className="text-slate-500">{claim.customer.name}, {claim.customer.phone} · paid {rupees(claim.paidPaise)} · <button type="button" className="font-medium text-blue-600" onClick={() => setOrderOpen(true)}>Open the order</button></p>
      {claim.earlier && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900"><b>Second look at case {claim.earlier.number}.</b> The first decision was: {words(claim.earlier.decision).toLowerCase()}{claim.earlier.refundPaise > 0 && ` of ${rupees(claim.earlier.refundPaise)}`}. {claim.earlier.note}</p>}
      {claim.shopAnswer ? <p><b>The shop:</b> {claim.shopAnswer}</p> : <p className="text-amber-700">The shop has not answered yet.</p>}
      {seen && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4">
          <h3 className="font-bold text-slate-900">What was recorded when this was reported</h3>
          {seen.items.filter(({ id }) => !claim.itemIds.length || claim.itemIds.includes(id)).map((item) => (
            <div key={item.id}><b>{item.name}{item.tag && `, tag ${item.tag}`}</b>: {item.received} came in, {item.packed} packed, {item.returned} given back, {item.missing} missing. {item.condition ? `Seen before the work: ${item.condition}.` : 'No marks were written down before the work.'}
              {item.photos.length > 0 && <span className="mt-1 flex gap-2">{item.photos.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt={item.name} className="size-16 rounded-lg object-cover" /></a>)}</span>}
              {seen.work.filter(({ itemId }) => itemId === item.id).map((one, i) => <p key={i} className="text-xs text-slate-500">{when(one.at)}: {words(one.to)}{one.note && `, ${one.note}`}</p>)}</div>
          ))}
          {seen.handovers.map((one, i) => <p key={i} className="text-xs text-slate-600">{when(one.at)}: {one.bagCodes.join(', ')} from {one.from} to {one.to} ({one.proof})</p>)}
          {seen.bags.filter(({ isMissing }) => isMissing).map((bag) => <p key={bag.code} className="font-medium text-rose-700">Bag {bag.code} was missing, last with the {bag.holder}</p>)}
        </div>
      )}
      {claim.decision && <p><b>{words(claim.decision)}</b>{claim.refundPaise > 0 && ` ${rupees(claim.refundPaise)}, paid by ${claim.paidBy === 'shop' ? 'the shop' : 'Infinity'}`}: {claim.decisionNote}</p>}
      {isOpen && !claim.isMine && <button type="button" disabled={busy} className={button} onClick={() => void send('/take')}>Take this case</button>}
      {isOpen && claim.isMine && (
        <>
          <Field label="Decision"><select value={decision} onChange={(e) => { setDecision(e.target.value as typeof decision); setAmount(e.target.value === 'refund' ? inForm(claim.paidPaise) : '') }} className={box}><option value="">Choose</option>{claimDecisions.map((one) => <option key={one} value={one}>{decisionNames[one]}</option>)}</select></Field>
          {isMoney && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Amount (₹)" note="It goes to the wallet of the customer at once."><input type="number" min={1} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} className={box} /></Field>
              <Field label="Who pays for it?" note="The shop: it is taken from its next payout."><select value={paidBy} onChange={(e) => setPaidBy(e.target.value as 'shop')} className={box}><option value="shop">The shop</option><option value="infinity">Infinity</option></select></Field>
            </div>
          )}
          <Field label="Explain it" note="The customer and the shop read this."><textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={box} /></Field>
          <button type="button" disabled={busy || !decision || note.trim().length < 5 || (isMoney && !(Number(amount) > 0))} className={button} onClick={() => void send('/decide', { decision, note: note.trim(), paidBy, refundPaise: isMoney ? toPaise(amount) : 0 })}>Decide</button>
        </>
      )}
      {claim.status === 'decided' && <button type="button" disabled={busy} className={plainButton} onClick={() => void send('/close')}>The customer has it back: close the case</button>}
      <ActionError error={error} />
    </Window>
  )
}
