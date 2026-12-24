import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { adminStoreSchema, categorySchema } from '@shared/contracts/grocery'
import { adminBannerSchema, type AdminBannerDto, type bannerLinkTypes } from '@shared/contracts/grocery/marketing'
import { box, button, Cell, IconButton, ImageField, Panel, plainButton, SearchBox, Switch, TableCard, Thumb, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { DayFields, fromDaysForm, phaseOf, PhasePill, showDays, toDaysForm, useRows } from './MarketingParts'
import { ActionError, api, Field, Note } from './parts'

type LinkType = (typeof bannerLinkTypes)[number]
type Targets = Record<'store' | 'category', { id: string; name: string }[]>
const storesSchema = z.array(adminStoreSchema)
const categoriesSchema = z.array(categorySchema)
const fetchTargets = async (): Promise<Targets> => {
  const [store, category] = await Promise.all([api('/stores', storesSchema), api('/categories', categoriesSchema)])
  return { store, category }
}
const linkNames: Record<LinkType, string> = { none: 'Nothing', store: 'A store', category: 'A category' }

export function BannersPage() {
  const targets = useLoad(fetchTargets)
  return <LoadState {...targets}>{(found) => <Banners targets={found} />}</LoadState>
}

function Banners({ targets }: { targets: Targets }) {
  const { state, busy, error, save, remove } = useRows('/banners', adminBannerSchema)
  const [edited, setEdited] = useState<AdminBannerDto>()
  /** A new number empties the form after a banner was added. */
  const [round, setRound] = useState(0)
  const reset = () => {
    setEdited(undefined)
    setRound(round + 1)
  }

  return (
    <div className="space-y-6">
      <Note>The Customer app still shows its own three built-in Grocery banners. The banners made here are ready for it, but it does not read them yet.</Note>
      <BannerForm
        key={edited?.id ?? round}
        banner={state.data?.find((row) => row.id === edited?.id)}
        targets={targets}
        busy={busy}
        onSave={(body) => void save(body, edited?.id).then((ok) => ok && reset())}
        onReset={reset}
      />
      <ActionError error={error} />
      <LoadState {...state}>
        {(banners) => (
          <BannerTable
            banners={banners}
            targets={targets}
            busy={busy}
            onChange={(banner) => void save(banner, banner.id)}
            onEdit={(banner) => {
              setEdited(banner)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onRemove={(banner) => {
              void remove(banner.id, `Delete the banner "${banner.title}"? This cannot be undone.`).then((ok) => ok && edited?.id === banner.id && reset())
            }}
          />
        )}
      </LoadState>
    </div>
  )
}

function BannerTable({
  banners,
  targets,
  busy,
  onChange,
  onEdit,
  onRemove,
}: {
  banners: AdminBannerDto[]
  targets: Targets
  busy: boolean
  onChange: (banner: AdminBannerDto) => void
  onEdit: (banner: AdminBannerDto) => void
  onRemove: (banner: AdminBannerDto) => void
}) {
  const [query, setQuery] = useState('')
  const found = banners.filter((banner) => banner.title.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown, start, pager } = usePager(found)
  const opens = ({ linkType, linkId }: AdminBannerDto) =>
    linkType === 'none' ? 'Nothing' : (targets[linkType].find((target) => target.id === linkId)?.name ?? `A removed ${linkType}`)
  return (
    <>
      <Toolbar note={`${found.length} ${found.length === 1 ? 'banner' : 'banners'}`}>
        <SearchBox label="Search by title" value={query} onChange={setQuery} />
      </Toolbar>
      <TableCard columns={['SI', 'Banner Info', 'Tap Opens', 'Dates', 'Order', 'Status', 'Action']} isEmpty={!found.length} empty="No banners yet" footer={pager}>
        {shown.map((banner, index) => (
          <tr key={banner.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={banner.image} name={banner.title} className="h-14 w-28" />
                <span className="font-semibold text-slate-900">{banner.title}</span>
              </div>
            </Cell>
            <Cell>{opens(banner)}</Cell>
            <Cell>{showDays(banner)}</Cell>
            <Cell>{banner.sortOrder}</Cell>
            <Cell>
              <div className="flex items-center gap-2">
                <Switch label={`${banner.title} is active`} on={banner.isActive} disabled={busy} onChange={(isActive) => onChange({ ...banner, isActive })} />
                <PhasePill phase={phaseOf(banner)} />
              </div>
            </Cell>
            <Cell className="whitespace-nowrap">
              <IconButton icon={Pencil} label={`Edit ${banner.title}`} onClick={() => onEdit(banner)} />
              <IconButton icon={Trash2} label={`Delete ${banner.title}`} tone="red" disabled={busy} onClick={() => onRemove(banner)} />
            </Cell>
          </tr>
        ))}
      </TableCard>
    </>
  )
}

function BannerForm({
  banner,
  targets,
  busy,
  onSave,
  onReset,
}: {
  banner?: AdminBannerDto
  targets: Targets
  busy: boolean
  onSave: (body: object) => void
  onReset: () => void
}) {
  const [title, setTitle] = useState(banner?.title ?? '')
  const [image, setImage] = useState(banner?.image ?? '')
  const [linkType, setLinkType] = useState<LinkType>(banner?.linkType ?? 'none')
  const [linkId, setLinkId] = useState(banner?.linkId ?? '')
  const [sortOrder, setSortOrder] = useState(String(banner?.sortOrder ?? 0))
  const [days, setDays] = useState(() => toDaysForm(banner))

  return (
    <Panel title={banner ? 'Edit Banner' : 'Add New Banner'}>
      <form
        className="grid items-start gap-6 lg:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSave({
            title,
            image,
            linkType,
            linkId: linkId || null,
            sortOrder: Number(sortOrder),
            ...fromDaysForm(days),
            isActive: banner?.isActive ?? true,
          })
        }}
      >
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Banner title">
              <input required minLength={2} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New banner" className={box} />
            </Field>
          </div>
          <Field label="Tap opens">
            <select
              value={linkType}
              onChange={(e) => {
                setLinkType(e.target.value as LinkType)
                setLinkId('')
              }}
              className={box}
            >
              {Object.entries(linkNames).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          {linkType !== 'none' && (
            <Field label={linkType === 'store' ? 'Store' : 'Category'}>
              <select required value={linkId} onChange={(e) => setLinkId(e.target.value)} className={box}>
                <option value="">Select</option>
                {targets[linkType].map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <DayFields value={days} onChange={setDays} />
          <Field label="Display order" note="The lowest number comes first.">
            <input type="number" required min={0} max={10_000} step={1} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={box} />
          </Field>
        </div>
        <ImageField label="Banner image" folder="grocery/banners" value={image} onChange={setImage} wide />
        <div className="flex gap-3 lg:col-span-2">
          <button type="button" onClick={onReset} className={plainButton}>
            {banner ? 'Cancel Edit' : 'Reset'}
          </button>
          <button type="submit" disabled={busy || !image} className={button}>
            {banner ? 'Update Banner' : 'Submit'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
