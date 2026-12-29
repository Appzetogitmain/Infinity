import { useCallback, useState } from 'react'
import { z } from 'zod'
import { adminWarehouseSchema, contractSchema, invoiceDetailSchema, invoiceSchema, movementSchema, ownWarehouseInputSchema, stockSchema, type AdminWarehouseDto, type ContractDto } from '@shared/contracts/warehousing'
import { ActionError, AddButton, control, Pill, PillTabs, rowButton, smallButton, Switch, useAction, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { adminSession } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { InvoiceList } from '../Invoices'
import { AskWindow, dateTime, day, History, Line, List, MovementList, rupees, StatusPill, TextFields, Two, unitName, unitsOf, warehouseFields, type Fields } from '../parts'

/** What an admin does for Warehousing: approve buildings, run those of Infinity, and look into disputes. */

const api = <T extends z.ZodType>(path: string, schema: T, options?: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown }) => adminSession.moduleRequest('warehousing', path, schema, options)
const warehousesSchema = z.array(adminWarehouseSchema)
const fetchWarehouses = () => api('/warehouses', warehousesSchema)
const states: Record<AdminWarehouseDto['approvalStatus'], [string, Tone]> = { pending: ['To approve', 'amber'], approved: ['Approved', 'green'], rejected: ['Rejected', 'red'] }

export function WarehousesPage() {
  const state = useLoad(fetchWarehouses)
  const { run, busy, error } = useAction()
  const [status, setStatus] = useState<AdminWarehouseDto['approvalStatus'] | 'all'>('all')
  const [rejecting, setRejecting] = useState<AdminWarehouseDto>()
  const [isAdding, setAdding] = useState(false)
  const change = (path: string, method: 'POST' | 'PUT', body: unknown) => run(async () => state.setData(await api(path, warehousesSchema, { method, body })))
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-6">
          <PillTabs value={status} onChange={setStatus} tabs={[{ value: 'all', label: 'All' }, ...(['pending', 'approved', 'rejected'] as const).map((value) => ({ value, label: states[value][0], count: rows.filter((row) => row.approvalStatus === value).length }))]} />
          <ActionError error={error} />
          <List
            rows={rows.filter((row) => status === 'all' || row.approvalStatus === status)} label="Name, city or phone" empty="No warehouses yet" words={(row) => `${row.name} ${row.city} ${row.pincode} ${row.contactName} ${row.phone}`}
            note="Approve the papers of the owner first, under Partner Sign-ups." tools={<AddButton label="Add an Infinity warehouse" onClick={() => setAdding(true)} />} columns={['Warehouse', 'Address', 'Contact', 'Space', 'Contracts', 'Status', 'Offered']}
            cells={(row) => [
              <div className="space-y-1"><Two top={row.name} bottom={`Since ${dateTime(row.createdAt)}`} />{row.isOurs && <Pill tone="blue">Run by Infinity</Pill>}</div>, `${row.addressLine}, ${row.city}, ${row.state} ${row.pincode}`, <Two top={row.contactName} bottom={`+91 ${row.phone}`} />,
              <Two top={`${row.unitsReserved} of ${row.units}`} bottom="pallet places reserved" />, row.contracts,
              <div className="space-y-2">
                <Pill tone={states[row.approvalStatus][1]}>{states[row.approvalStatus][0]}</Pill>
                {row.rejectionReason && <p className="max-w-48 text-xs text-slate-500">{row.rejectionReason}</p>}
                {row.approvalStatus !== 'approved' && (
                  <div className="flex gap-2">
                    <button type="button" className={`${rowButton} bg-emerald-600`} disabled={busy} onClick={() => void change(`/warehouses/${row.id}/decision`, 'POST', { decision: 'approve' })}>Approve</button>
                    {row.approvalStatus === 'pending' && <button type="button" className={`${rowButton} bg-rose-600`} disabled={busy} onClick={() => setRejecting(row)}>Reject</button>}
                  </div>
                )}
              </div>,
              <Switch label={`${row.name} is offered to sellers`} on={row.isActive} disabled={busy || row.approvalStatus !== 'approved'} onChange={(isActive) => void change(`/warehouses/${row.id}/active`, 'PUT', { isActive })} />,
            ]}
          />
          {rejecting && <AskWindow title={`Reject ${rejecting.name}`} note="The owner reads the reason, corrects the details and sends it again." submit="Reject" onClose={() => setRejecting(undefined)} onSend={async (reason) => state.setData(await api(`/warehouses/${rejecting.id}/decision`, warehousesSchema, { method: 'POST', body: { decision: 'reject', reason } }))} />}
          {isAdding && <AddOurs onClose={() => setAdding(false)} onSaved={state.setData} />}
        </div>
      )}
    </LoadState>
  )
}

const ownFields = [...warehouseFields, ['managerName', 'Name of the manager'], ['managerPhone', 'Phone of the manager', 'The manager logs in with it as a partner and accepts the invitation.']] as const
function AddOurs({ onClose, onSaved }: { onClose: () => void; onSaved: (rows: AdminWarehouseDto[]) => void }) {
  const { run, busy, error } = useAction()
  const [values, setValues] = useState<Fields>(() => Object.fromEntries(ownFields.map(([name]) => [name, ''])))
  const save = async () => {
    const isDone = await run(async () => {
      const checked = ownWarehouseInputSchema.safeParse(values)
      if (!checked.success) throw new Error([...new Set(checked.error.issues.map(({ message }) => message))].join(' '))
      onSaved(await api('/warehouses', warehousesSchema, { method: 'POST', body: checked.data }))
    })
    if (isDone) onClose()
  }
  return (
    <Window wide title="Add an Infinity warehouse" note="Run by our own people. It is open at once." onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Add'} isBlocked={busy}>
      <TextFields fields={ownFields} values={values} onChange={setValues} />
      <ActionError error={error} />
    </Window>
  )
}

const fetchInvoices = () => api('/invoices', z.array(invoiceSchema))
const fetchInvoice = (id: string) => api(`/invoices/${id}`, invoiceDetailSchema)
export const InvoicesPage = () => <InvoiceList load={fetchInvoices} loadOne={fetchInvoice} note="What sellers owe for each month. The money of a paid invoice is in the Payments pages." />

const fetchContracts = () => api('/contracts', z.array(contractSchema))
export function ContractsPage() {
  const state = useLoad(fetchContracts)
  const [open, setOpen] = useState<ContractDto>()
  return (
    <LoadState {...state}>
      {(rows) => (
        <>
          <List
            rows={rows} label="Seller or warehouse" empty="No contracts yet" note="Infinity keeps the deposits until a contract ends." words={(row) => `${row.seller.businessName} ${row.warehouse.name} ${row.goods}`} columns={['Seller', 'Warehouse', 'Space', 'Time', 'Deposit paid', 'Status', '']}
            cells={(row) => [
              <Two top={row.seller.businessName} bottom={`+91 ${row.seller.phone}`} />, <Two top={row.warehouse.name} bottom={row.warehouse.city} />, <Two top={unitsOf(row)} bottom={row.zoneName} />, `${day(row.startDay)} – ${day(row.endDay) || 'until notice'}`, rupees(row.paidPaise), <StatusPill value={row.status} />,
              <button type="button" className={smallButton} onClick={() => setOpen(row)}>Open</button>,
            ]}
          />
          {open && (
            <Window wide title={`${open.seller.businessName} at ${open.warehouse.name}`} onClose={() => setOpen(undefined)}>
              <StatusPill value={open.status} />
              <Line label="Goods">{open.goods}</Line>
              <Line label={`A ${unitName(open.kind, false)} and day`}>{rupees(open.storagePaise)}</Line>
              <Line label="Deposit">{rupees(open.depositPaise)}</Line>
              <Line label="Notice">{open.noticeDays} days</Line>
              {open.status === 'ended' && <Line label="Given back / kept">{rupees(open.returnedPaise)} / {rupees(open.duesPaise)} {open.duesNote}</Line>}
              {open.terms && <p className="rounded-xl bg-slate-50 p-4 whitespace-pre-wrap">{open.terms}</p>}
              <History events={open.history} />
            </Window>
          )}
        </>
      )}
    </LoadState>
  )
}

/** To settle a dispute about stock: what is in a warehouse, and every movement that led to it. */
export function StockPage() {
  const state = useLoad(fetchWarehouses)
  const [id, setId] = useState('')
  return (
    <LoadState {...state}>
      {(rows) => {
        const chosen = id || rows[0]?.id
        if (!chosen) return <List rows={[]} columns={['Product']} cells={() => []} words={() => ''} empty="No warehouses yet" />
        return (
          <div className="space-y-6">
            <select aria-label="Warehouse" className={control} value={chosen} onChange={(e) => setId(e.target.value)}>{rows.map((row) => <option key={row.id} value={row.id}>{row.name}, {row.city}</option>)}</select>
            <WarehouseStock key={chosen} id={chosen} />
          </div>
        )
      }}
    </LoadState>
  )
}
function WarehouseStock({ id }: { id: string }) {
  const [tab, setTab] = useState<'stock' | 'movements'>('stock')
  const stock = useLoad(useCallback(() => api(`/warehouses/${id}/stock`, z.array(stockSchema)), [id]))
  const movements = useLoad(useCallback(() => api(`/warehouses/${id}/movements`, z.array(movementSchema)), [id]))
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'In the bins' }, { value: 'movements', label: 'Movements' }]} />
      {tab === 'stock' ? (
        <LoadState {...stock}>
          {(rows) => (
            <List
              rows={rows} label="SKU, seller or bin" empty="Nothing in the bins" words={(row) => `${row.sku} ${row.sellerName} ${row.bin} ${row.batch}`} columns={['Product', 'Seller', 'Batch', 'Bin', 'Quantity', 'Reserved']}
              cells={(row) => [<Two top={row.sku} bottom={row.name} />, row.sellerName, <Two top={row.batch || '—'} bottom={day(row.expiresOn)} />, `${row.bin}${row.state === 'damaged' ? ' (damaged)' : ''}`, row.quantity, row.reserved]}
            />
          )}
        </LoadState>
      ) : <LoadState {...movements}>{(rows) => <MovementList movements={rows} />}</LoadState>}
    </div>
  )
}
