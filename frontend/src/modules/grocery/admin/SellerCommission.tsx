import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { adminSellerSchema, type AdminSellerDto } from '@shared/contracts/grocery/sellers'
import { downloadCsv } from '../../../admin/exports'
import { ActionError, box, Cell, ExportButton, Field, IconButton, SearchBox, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, inForm, toBps } from './parts'
import { ApprovalPill, fetchSellers, shortId } from './SellerParts'

/** What the platform keeps of each seller's sales. */
export function CommissionPage() {
  const state = useLoad(fetchSellers)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<AdminSellerDto>()
  const query = search.trim().toLowerCase()
  const rows = (state.data ?? []).filter((seller) => `${seller.name} ${shortId(seller.id)}`.toLowerCase().includes(query))
  const { shown, start, pager } = usePager(rows)
  const save = () =>
    downloadCsv('seller-commission', ['Seller', 'Seller ID', 'Commission (%)', 'Status'], rows.map((s) => [s.name, s.id, s.commissionBps / 100, s.approvalStatus]))

  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Charged on the item amount of an order, without GST and fees. A change applies to new orders only.">
            <SearchBox label="Search by seller name or ID" value={search} onChange={setSearch} />
            <ExportButton disabled={!rows.length} onClick={save} />
          </Toolbar>
          <TableCard columns={['S.No', 'Seller Name', 'Seller ID', 'Commission', 'Status', { label: 'Action', className: 'text-right' }]} isEmpty={!rows.length} empty="No sellers found" footer={pager}>
            {shown.map((seller, i) => (
              <tr key={seller.id} className="hover:bg-slate-50/80">
                <Cell>{start + i + 1}</Cell>
                <Cell className="font-semibold text-slate-900">{seller.name}</Cell>
                <Cell>{shortId(seller.id)}</Cell>
                <Cell className="font-semibold">{inForm(seller.commissionBps)}%</Cell>
                <Cell>
                  <ApprovalPill state={seller.approvalStatus} />
                </Cell>
                <Cell className="text-right">
                  <IconButton icon={Pencil} label={`Edit the commission of ${seller.name}`} onClick={() => setEditing(seller)} />
                </Cell>
              </tr>
            ))}
          </TableCard>
          {editing && <CommissionWindow seller={editing} onClose={() => setEditing(undefined)} onSaved={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function CommissionWindow({ seller, onClose, onSaved }: { seller: AdminSellerDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [percent, setPercent] = useState(inForm(seller.commissionBps))
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/sellers/${seller.id}/commission`, adminSellerSchema, { method: 'PUT', body: { commissionBps: toBps(percent) } })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title="Edit Seller Commission" note={`${seller.name} · ${shortId(seller.id)}`} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Update'} isBlocked={busy || percent === ''}>
      <Field label="Commission (%)" note="Orders placed before keep the rate they were placed with.">
        <input autoFocus type="number" required min={0} max={100} step={0.01} placeholder="e.g., 10" value={percent} onChange={(e) => setPercent(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
