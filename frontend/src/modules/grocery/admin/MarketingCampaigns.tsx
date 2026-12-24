import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { adminStoreSchema, productSchema } from '@shared/contracts/grocery'
import { campaignSchema, type CampaignDto } from '@shared/contracts/grocery/marketing'
import {
  AddButton, box, Cell, control, ExportButton, IconButton, SearchBox, Switch, TableCard, Toolbar, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { DayFields, phaseOf, PhasePill, showDay, toDaysForm, useRows, type Phase } from './MarketingParts'
import { ActionError, api, downloadCsv, Field, inForm, Note, rupees, toPaise, Two } from './parts'

type Kind = CampaignDto['kind']

export const BasicCampaignsPage = () => <Campaigns kind="basic" />
export const ProductCampaignsPage = () => <Campaigns kind="product" />

function Campaigns({ kind }: { kind: Kind }) {
  const { state, busy, error, save, remove } = useRows(`/campaigns?kind=${kind}`, campaignSchema)
  const [open, setOpen] = useState<CampaignDto | 'new'>()
  return (
    <div className="space-y-6">
      <Note>
        {kind === 'basic'
          ? 'Campaigns are saved here, but the Customer app does not show them yet.'
          : 'Campaign prices are saved here, but the cart still charges the normal price: checkout does not read them yet.'}
      </Note>
      {!open && <ActionError error={error} />}
      <LoadState {...state}>
        {(campaigns) => (
          <CampaignTable
            kind={kind}
            campaigns={campaigns}
            busy={busy}
            onAdd={() => setOpen('new')}
            onEdit={setOpen}
            onChange={(campaign) => void save(campaign, campaign.id)}
            onRemove={(campaign) => void remove(campaign.id, `Delete the campaign "${campaign.title}"? This cannot be undone.`)}
          />
        )}
      </LoadState>
      {open && (
        <CampaignWindow
          kind={kind}
          campaign={open === 'new' ? undefined : open}
          busy={busy}
          error={error}
          onSave={(body) => void save(body, open === 'new' ? undefined : open.id).then((ok) => ok && setOpen(undefined))}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  )
}

function CampaignTable({
  kind,
  campaigns,
  busy,
  onAdd,
  onEdit,
  onChange,
  onRemove,
}: {
  kind: Kind
  campaigns: CampaignDto[]
  busy: boolean
  onAdd: () => void
  onEdit: (campaign: CampaignDto) => void
  onChange: (campaign: CampaignDto) => void
  onRemove: (campaign: CampaignDto) => void
}) {
  const [query, setQuery] = useState('')
  const [phase, setPhase] = useState<Phase | ''>('')
  const found = campaigns.filter(
    (c) => (!phase || phaseOf(c) === phase) && `${c.title} ${c.product?.name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())
  )
  const { shown, start, pager } = usePager(found)
  const isProduct = kind === 'product'
  return (
    <>
      <Toolbar note={`${found.length} ${found.length === 1 ? 'campaign' : 'campaigns'}`}>
        <SearchBox label="Search by title" value={query} onChange={setQuery} />
        <select aria-label="Status" value={phase} onChange={(e) => setPhase(e.target.value as Phase | '')} className={control}>
          <option value="">Every status</option>
          <option value="live">Active</option>
          <option value="scheduled">Scheduled</option>
          <option value="expired">Expired</option>
          <option value="off">Off</option>
        </select>
        <ExportButton
          disabled={!found.length}
          onClick={() =>
            downloadCsv(
              `grocery-${kind}-campaigns`,
              ['Title', 'Start date', 'End date', 'Start time', 'End time', ...(isProduct ? ['Product', 'Price'] : []), 'Status'],
              found.map((c) => [
                c.title,
                c.startDay,
                c.endDay,
                c.startTime,
                c.endTime,
                ...(isProduct ? [c.product ? `${c.product.name} (${c.product.packLabel})` : '', c.pricePaise / 100] : []),
                phaseOf(c),
              ])
            )
          }
        />
        <AddButton label="Add New Campaign" onClick={onAdd} />
      </Toolbar>
      <TableCard
        columns={['SI', 'Title', ...(isProduct ? ['Product', 'Date', 'Time', 'Price'] : ['Date Duration', 'Time Duration']), 'Status', 'Action']}
        isEmpty={!found.length}
        empty="No campaigns found"
        footer={pager}
      >
        {shown.map((campaign, index) => (
          <tr key={campaign.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell className="font-semibold text-slate-900">{campaign.title}</Cell>
            {isProduct && (
              <Cell>
                {campaign.product ? (
                  <Two top={`${campaign.product.name} (${campaign.product.packLabel})`} bottom={campaign.product.storeName} />
                ) : (
                  'A removed product'
                )}
              </Cell>
            )}
            <Cell className="whitespace-nowrap">
              {showDay(campaign.startDay)} - {showDay(campaign.endDay)}
            </Cell>
            <Cell className="whitespace-nowrap">
              {campaign.startTime} - {campaign.endTime}
            </Cell>
            {isProduct && (
              <Cell>
                <Two top={rupees(campaign.pricePaise)} bottom={campaign.product && `Normally ${rupees(campaign.product.pricePaise)}`} />
              </Cell>
            )}
            <Cell>
              <div className="flex items-center gap-2">
                <Switch label={`${campaign.title} is active`} on={campaign.isActive} disabled={busy} onChange={(isActive) => onChange({ ...campaign, isActive })} />
                <PhasePill phase={phaseOf(campaign)} />
              </div>
            </Cell>
            <Cell className="whitespace-nowrap">
              <IconButton icon={Pencil} label={`Edit ${campaign.title}`} onClick={() => onEdit(campaign)} />
              <IconButton icon={Trash2} label={`Delete ${campaign.title}`} tone="red" disabled={busy} onClick={() => onRemove(campaign)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
    </>
  )
}

function CampaignWindow({
  kind,
  campaign,
  busy,
  error,
  onSave,
  onClose,
}: {
  kind: Kind
  campaign?: CampaignDto
  busy: boolean
  error?: string
  onSave: (body: object) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(campaign?.title ?? '')
  const [days, setDays] = useState(() => toDaysForm(campaign))
  const [startTime, setStartTime] = useState(campaign?.startTime ?? '')
  const [endTime, setEndTime] = useState(campaign?.endTime ?? '')
  const [packId, setPackId] = useState(campaign?.packId ?? '')
  const [price, setPrice] = useState(campaign?.pricePaise ? inForm(campaign.pricePaise) : '')
  const isProduct = kind === 'product'
  return (
    <Window
      title={campaign ? 'Edit Campaign' : 'Add New Campaign'}
      note="Dates and times are in Indian time."
      submit={campaign ? 'Update Campaign' : 'Create Campaign'}
      isBlocked={busy || (isProduct && !packId)}
      onSubmit={() =>
        onSave({
          kind,
          title,
          ...days,
          startTime,
          endTime,
          packId: packId || null,
          pricePaise: isProduct ? toPaise(price) : 0,
          isActive: campaign?.isActive ?? true,
        })
      }
      onClose={onClose}
    >
      <Field label="Title">
        <input required minLength={2} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enter campaign title" className={box} />
      </Field>
      {isProduct && <ProductPicker packId={packId} onChange={setPackId} />}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <DayFields required value={days} onChange={setDays} />
        <Field label="Start time">
          <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className={box} />
        </Field>
        <Field label="End time">
          <input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className={box} />
        </Field>
        {isProduct && (
          <Field label="Price (₹)" note="It must be below the normal price.">
            <input type="number" required min={0.01} step={0.01} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className={box} />
          </Field>
        )}
      </div>
      <ActionError error={error} />
    </Window>
  )
}

const storesSchema = z.array(adminStoreSchema)
const productsSchema = z.array(productSchema)
const fetchShelves = async () => {
  const [stores, products] = await Promise.all([api('/stores', storesSchema), api('/products', productsSchema)])
  return { stores, products }
}

/** First the store, then one pack of one of its products. */
function ProductPicker({ packId, onChange }: { packId: string; onChange: (packId: string) => void }) {
  const state = useLoad(fetchShelves)
  const [chosen, setChosen] = useState<string>()
  return (
    <LoadState {...state}>
      {({ stores, products }) => {
        const storeId = chosen ?? products.find((product) => product.packs.some((pack) => pack.id === packId))?.storeId ?? ''
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Seller">
              <select
                required
                value={storeId}
                onChange={(e) => {
                  setChosen(e.target.value)
                  onChange('')
                }}
                className={box}
              >
                <option value="">Select</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Product">
              <select required disabled={!storeId} value={packId} onChange={(e) => onChange(e.target.value)} className={box}>
                <option value="">Select</option>
                {products
                  .filter((product) => product.storeId === storeId)
                  .flatMap((product) =>
                    product.packs.map((pack) => (
                      <option key={pack.id} value={pack.id}>
                        {product.name} ({pack.label}), {rupees(pack.pricePaise)}
                      </option>
                    ))
                  )}
              </select>
            </Field>
          </div>
        )
      }}
    </LoadState>
  )
}
