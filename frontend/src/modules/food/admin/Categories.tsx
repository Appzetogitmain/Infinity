import { useEffect, useState, type FormEvent } from 'react'
import { BadgeCheck, Download, Globe, LoaderCircle, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import { z } from 'zod'
import { adminCategorySchema, dietScopes, type AdminCategoryDto, type AdminCategoryInput, type DietScope } from '@shared/contracts/food/categories'
import { zoneSchema } from '@shared/contracts/food/zones'
import { LoadState } from '../../../shell/Page'
import { adminSession, photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, useAction, words } from './parts'
import { printTable } from '../../../admin/exports'

const listSchema = z.array(adminCategorySchema)
const zonesSchema = z.array(zoneSchema)
const allSchema = adminCategorySchema.pick({ image: true })
const fetchPage = async () => {
  const [categories, zones, all] = await Promise.all([api('/categories', listSchema), api('/zones', zonesSchema), api('/categories/all', allSchema)])
  return { categories, zones, all }
}

const diets: Record<DietScope, [label: string, tone: string]> = {
  veg: ['Veg', 'border-green-200 bg-green-50 text-green-700'],
  non_veg: ['Non-Veg', 'border-red-200 bg-red-50 text-red-700'],
  both: ['Both', 'border-slate-200 bg-slate-100 text-slate-700'],
}
const approvals = {
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  rejected: 'border-rose-200 bg-rose-50 text-rose-700',
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
}
const pill = 'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold'
const box = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-400'
const head = 'px-4 py-4 text-[11px] font-bold tracking-wider text-slate-600 uppercase'
const act = 'rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm disabled:opacity-50'

const isWaiting = (category: AdminCategoryDto) => category.approvalStatus === 'pending' || category.pendingEdit !== null
const fullName = (category: AdminCategoryDto) => (category.parentName ? `${category.parentName} › ${category.name}` : category.name)

/** The menu categories: shared ones, and those restaurants made, which wait here for an answer. */
export function CategoriesPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [onlyWaiting, setOnlyWaiting] = useState(false)
  /** The category in the window. "new" is an empty form. */
  const [open, setOpen] = useState<AdminCategoryDto | 'new'>()

  /** Shows what the server saved at once. The list loads again behind it, for the order and the counts. */
  const show = (saved: AdminCategoryDto) => {
    state.setData(
      (now) =>
        now && {
          ...now,
          categories: now.categories.some(({ id }) => id === saved.id)
            ? now.categories.map((category) => (category.id === saved.id ? saved : category))
            : [saved, ...now.categories],
        }
    )
    return state.reload()
  }
  // The buttons wait for the list, so an older answer never undoes a newer change.
  const change = (path: string, method: 'POST' | 'PATCH', body?: unknown) =>
    run(async () => show(await api(path, adminCategorySchema, { method, body })))
  const reject = (category: AdminCategoryDto) => {
    const reason = window.prompt(`Reject "${category.name}" with a reason. The restaurant will read it:`)?.trim()
    if (reason) void change(`/categories/${category.id}/decision`, 'POST', { decision: 'reject', reason })
  }
  const share = (category: AdminCategoryDto) => {
    if (window.confirm(`Make "${category.name}" global for every restaurant?`)) void change(`/categories/${category.id}/share`, 'POST')
  }
  const remove = (category: AdminCategoryDto) => {
    if (!window.confirm(`Delete "${category.name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/categories/${category.id}`, z.null(), { method: 'DELETE' })
      state.setData((now) => now && { ...now, categories: now.categories.filter(({ id }) => id !== category.id) })
      await state.reload()
    })
  }

  return (
    <LoadState {...state}>
      {({ categories, zones, all }) => {
        const wanted = query.trim().toLowerCase()
        const shown = categories.filter(
          (category) =>
            (!onlyWaiting || isWaiting(category)) &&
            `${fullName(category)} ${diets[category.dietScope][0]} ${category.createdByName || 'Admin'}`.toLowerCase().includes(wanted)
        )
        const waiting = categories.filter(isWaiting).length
        const exportList = () =>
          printTable(
            'Category List',
            ['SL', 'Category', 'Diet scope', 'Visibility', 'Zone', 'Approval'],
            shown.map((category, index) => [
              String(index + 1),
              fullName(category),
              diets[category.dietScope][0],
              category.restaurantId ? 'Private' : 'Global',
              category.zoneName || 'Global',
              words(category.approvalStatus),
            ])
          )

        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="max-w-md text-sm text-slate-500">
                A category made by a restaurant waits here for approval. After that you can make it global, so every restaurant can use it.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 rounded-full border border-slate-200 p-1">
                  <button
                    type="button"
                    aria-pressed={!onlyWaiting}
                    onClick={() => setOnlyWaiting(false)}
                    className={`rounded-full px-3 py-2 text-xs font-semibold ${onlyWaiting ? 'text-slate-600' : 'bg-slate-900 text-white'}`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyWaiting}
                    onClick={() => setOnlyWaiting(true)}
                    className={`rounded-full px-3 py-2 text-xs font-semibold ${onlyWaiting ? 'bg-amber-600 text-white' : 'text-slate-600'}`}
                  >
                    Pending{waiting > 0 && ` (${waiting})`}
                  </button>
                </div>
                <label className="relative min-w-55">
                  <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    aria-label="Search categories"
                    placeholder="Search categories"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm outline-none focus:border-slate-900"
                  />
                </label>
                <button
                  type="button"
                  disabled={shown.length === 0}
                  onClick={exportList}
                  title="Opens the print window, where you can save it as a PDF"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 disabled:opacity-50"
                >
                  <Download className="size-4" /> Export
                </button>
                <button
                  type="button"
                  onClick={() => setOpen('new')}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white"
                >
                  <Plus className="size-4" /> Add Category
                </button>
              </div>
            </div>
            <AllIcon image={all.image} onSaved={(saved) => state.setData((now) => now && { ...now, all: saved })} />
            <ActionError error={error} />

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-240 table-fixed text-left">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className={`${head} w-[25%]`}>Category</th>
                    <th className={`${head} w-[17%]`}>Owner</th>
                    <th className={`${head} w-[15%]`}>Zone</th>
                    <th className={`${head} w-[10%] text-center`}>Diet</th>
                    <th className={`${head} w-[10%] text-center`}>Status</th>
                    <th className={`${head} w-[13%]`}>Approval</th>
                    <th className={`${head} w-[20%] text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((category) => (
                    <CategoryRow
                      key={category.id}
                      category={category}
                      busy={busy}
                      onActive={(isActive) => void change(`/categories/${category.id}`, 'PATCH', { isActive })}
                      onApprove={() => void change(`/categories/${category.id}/decision`, 'POST', { decision: 'approve' })}
                      onReject={() => reject(category)}
                      onShare={() => share(category)}
                      onEdit={() => setOpen(category)}
                      onRemove={() => remove(category)}
                    />
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && (
                <div className="px-6 py-20 text-center">
                  <p className="text-lg font-semibold text-slate-700">No categories found</p>
                  <p className="mt-1 text-sm text-slate-500">Try a different search or create a new category.</p>
                </div>
              )}
            </div>

            {open && (
              <CategoryWindow
                category={open === 'new' ? undefined : open}
                zones={zones}
                parents={categories.filter(
                  (other) =>
                    !other.parentId && !other.restaurantId && other.approvalStatus === 'approved' && (open === 'new' || other.id !== open.id)
                )}
                onClose={() => setOpen(undefined)}
                onSaved={(category) => void show(category)}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

function Picture({ image, name, className }: { image: string; name: string; className: string }) {
  return (
    <div className={`shrink-0 overflow-hidden rounded-2xl bg-slate-100 ${className}`}>
      {image ? (
        <img src={photoUrl(image)} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-sm font-bold text-slate-500">{name.slice(0, 1).toUpperCase()}</div>
      )}
    </div>
  )
}

function CategoryRow({
  category,
  busy,
  onActive,
  onApprove,
  onReject,
  onShare,
  onEdit,
  onRemove,
}: {
  category: AdminCategoryDto
  busy: boolean
  onActive: (isActive: boolean) => void
  onApprove: () => void
  onReject: () => void
  onShare: () => void
  onEdit: () => void
  onRemove: () => void
}) {
  const { approvalStatus, pendingEdit } = category
  const isPrivate = category.restaurantId !== null
  const [diet, dietTone] = diets[category.dietScope]
  return (
    <tr className="align-top hover:bg-slate-50/80">
      <td className="px-4 py-5">
        <div className="flex items-start gap-3">
          <Picture image={category.image} name={category.name} className="size-11" />
          <div className="min-w-0">
            <p className="truncate text-lg leading-6 font-semibold text-slate-900" title={fullName(category)}>
              {category.parentName && <span className="font-normal text-slate-400">{category.parentName} › </span>}
              {category.name}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>Items linked: {category.itemCount}</span>
              {category.subCount > 0 && <span>Sub-categories: {category.subCount}</span>}
            </div>
          </div>
        </div>
      </td>
      <td className="space-y-1 px-4 py-5 text-sm">
        <p className="leading-6 font-medium text-slate-800">{category.createdByName || 'Admin'}</p>
        <p className="text-xs text-slate-400">{isPrivate ? 'Private to creator' : 'Global category'}</p>
        {!isPrivate && category.createdByName && (
          <span className={`${pill} border-sky-200 bg-sky-50 text-sky-700`}>
            <Globe className="mr-1 size-3.5" /> Shared
          </span>
        )}
      </td>
      <td className="truncate px-4 py-5 text-sm font-medium text-slate-700">{category.zoneName || 'Global'}</td>
      <td className="px-4 py-5 text-center">
        <span className={`${pill} ${dietTone}`}>{diet}</span>
      </td>
      <td className="px-4 py-5 text-center">
        <button
          type="button"
          role="switch"
          aria-checked={category.isActive}
          aria-label={`${category.name} is active`}
          title={category.isActive ? 'Deactivate' : 'Activate'}
          disabled={busy}
          onClick={() => onActive(!category.isActive)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full disabled:opacity-60 ${category.isActive ? 'bg-blue-600' : 'bg-slate-300'}`}
        >
          <span className={`inline-block size-4 rounded-full bg-white transition-transform ${category.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
      </td>
      <td className="space-y-2 px-4 py-5">
        <span className={`${pill} ${approvals[approvalStatus]}`}>
          {approvalStatus === 'approved' && <BadgeCheck className="mr-1 size-3.5" />}
          {words(approvalStatus)}
        </span>
        {pendingEdit && (
          <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
            <p className="font-semibold">Change waiting</p>
            {pendingEdit.name !== category.name && (
              <p>
                <s className="text-amber-700/70">{category.name}</s> → {pendingEdit.name}
              </p>
            )}
            {pendingEdit.image !== category.image && (
              <div className="flex items-center gap-1">
                <Picture image={category.image} name={category.name} className="size-8" /> →
                <Picture image={pendingEdit.image} name={pendingEdit.name} className="size-8" />
              </div>
            )}
          </div>
        )}
        {category.rejectionReason && <p className="text-xs leading-5 text-rose-600">{category.rejectionReason}</p>}
      </td>
      <td className="px-4 py-5">
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-2">
            {(approvalStatus !== 'approved' || pendingEdit) && (
              <button type="button" disabled={busy} onClick={onApprove} className={`${act} bg-emerald-600`}>
                {pendingEdit ? 'Approve changes' : 'Approve'}
              </button>
            )}
            {isPrivate && approvalStatus !== 'rejected' && (
              <button type="button" disabled={busy} onClick={onReject} className={`${act} bg-rose-600`}>
                {pendingEdit ? 'Reject changes' : 'Reject'}
              </button>
            )}
            {isPrivate && approvalStatus === 'approved' && !pendingEdit && (
              <button type="button" disabled={busy} onClick={onShare} className={`${act} bg-sky-600`}>
                Make Global
              </button>
            )}
          </div>
          <div className="flex gap-1">
            <button type="button" title="Edit" aria-label={`Edit ${category.name}`} onClick={onEdit} className="rounded-lg p-2 text-blue-600 hover:bg-blue-50">
              <Pencil className="size-4" />
            </button>
            <button type="button" title="Delete" aria-label={`Delete ${category.name}`} disabled={busy} onClick={onRemove} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50">
              <Trash2 className="size-4" />
            </button>
          </div>
        </div>
      </td>
    </tr>
  )
}

const empty: AdminCategoryInput = { name: '', image: '', isActive: true, sortOrder: 0, dietScope: 'both', zoneId: null, parentId: null }

/** Adds a category, or changes one. */
function CategoryWindow({
  category,
  zones,
  parents,
  onClose,
  onSaved,
}: {
  category: AdminCategoryDto | undefined
  zones: z.infer<typeof zonesSchema>
  parents: AdminCategoryDto[]
  onClose: () => void
  onSaved: (category: AdminCategoryDto) => void
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<AdminCategoryInput>(() => {
    if (!category) return empty
    const { name, image, isActive, sortOrder, dietScope, zoneId, parentId } = category
    return { name, image, isActive, sortOrder, dietScope, zoneId, parentId }
  })
  const set = (part: Partial<AdminCategoryInput>) => setForm((now) => ({ ...now, ...part }))
  const hasSubs = (category?.subCount ?? 0) > 0

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const saved = await run(async () => {
      onSaved(await api(`/categories${category ? `/${category.id}` : ''}`, adminCategorySchema, { method: category ? 'PUT' : 'POST', body: form }))
    })
    if (saved) onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={category ? 'Edit Category' : 'Add Category'}
        className="relative flex max-h-[min(720px,calc(100vh-32px))] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{category ? 'Edit Category' : 'Add Category'}</h2>
            <p className="text-xs text-slate-500">Admin categories are approved immediately. Those of a restaurant can be changed here too.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100">
            <X className="size-5 text-slate-500" />
          </button>
        </div>
        <form onSubmit={(e) => void submit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm font-medium text-slate-700">
            <label className="block space-y-2">
              <span>Zone</span>
              <select value={form.zoneId ?? ''} onChange={(e) => set({ zoneId: e.target.value || null })} className={box}>
                <option value="">Global (all zones)</option>
                {zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}, {zone.city}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2">
              <span>Diet Scope</span>
              <select value={form.dietScope} onChange={(e) => set({ dietScope: e.target.value as DietScope })} className={box}>
                {dietScopes.map((scope) => (
                  <option key={scope} value={scope}>
                    {diets[scope][0]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2">
              <span>Category Name</span>
              <input autoFocus required minLength={2} maxLength={60} placeholder="Enter category name" value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
            </label>
            <label className="block space-y-2">
              <span>Parent category (optional)</span>
              <select disabled={hasSubs} value={form.parentId ?? ''} onChange={(e) => set({ parentId: e.target.value || null })} className={box}>
                <option value="">None: this is a top-level category</option>
                {parents.map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    {parent.name}
                  </option>
                ))}
              </select>
              <span className="block text-xs font-normal text-slate-500">
                {hasSubs
                  ? 'This category has sub-categories, so it stays at the top level.'
                  : 'Pick one to make this a sub-category, like Biryani under Rice. Only two levels are supported.'}
              </span>
            </label>
            <ImageField value={form.image} onChange={(image) => set({ image })} />
            <label className="block space-y-2">
              <span>Order</span>
              <input type="number" required min={0} max={10000} value={form.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) })} className={box} />
              <span className="block text-xs font-normal text-slate-500">The lowest number comes first in the app.</span>
            </label>
            <label className="flex items-center gap-3">
              <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} className="size-4" /> Active Status
            </label>
            <ActionError error={error} />
          </div>
          <div className="flex gap-3 border-t border-slate-200 px-6 py-4 text-sm font-medium">
            <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-slate-700">
              Cancel
            </button>
            <button type="submit" disabled={busy || !form.image} title={form.image ? undefined : 'Add a category image first'} className="flex-1 rounded-xl bg-blue-600 px-4 py-3 text-white disabled:opacity-50">
              {category ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function UploadButton({ label, busy, onFile }: { label: string; busy: boolean; onFile: (file: File) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 focus-within:border-slate-900">
      <Upload className="size-4" /> {label}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // so the same file can be chosen again
          if (file) onFile(file)
        }}
      />
    </label>
  )
}

/** The picture of "All", the first one in the app's row of categories. It is saved as soon as it is chosen. */
function AllIcon({ image, onSaved }: { image: string; onSaved: (saved: z.infer<typeof allSchema>) => void }) {
  const { run, busy, error } = useAction()
  const save = async (path: string) => onSaved(await api('/categories/all', allSchema, { method: 'PUT', body: { image: path } }))
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm font-medium text-slate-700 shadow-sm">
      <div className="flex flex-wrap items-center gap-4">
        <Picture image={image} name="All" className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-slate-900">Icon for “All”</p>
          <p className="text-xs font-normal text-slate-500">The first one in the row of categories in the app. A PNG without a background looks best.</p>
        </div>
        {busy && <LoaderCircle className="size-5 animate-spin text-blue-600" />}
        <UploadButton
          label={image ? 'Change Icon' : 'Upload Icon'}
          busy={busy}
          onFile={(file) => void run(async () => save(await adminSession.upload(file, 'food/categories')))}
        />
        {image && (
          <button type="button" disabled={busy} onClick={() => void run(() => save(''))} className="rounded-xl px-3 py-2.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50">
            Remove
          </button>
        )}
      </div>
      <ActionError error={error} />
    </div>
  )
}

function ImageField({ value, onChange }: { value: string; onChange: (path: string) => void }) {
  const { run, busy, error } = useAction()
  return (
    <div className="space-y-3">
      <p>
        Category Image <span className="text-red-600">*</span>
      </p>
      {value && <img src={photoUrl(value)} alt="Category preview" className="size-32 rounded-2xl border border-slate-300 object-cover" />}
      <div className="flex items-center gap-3">
        <UploadButton
          label={value ? 'Change Image' : 'Upload Image'}
          busy={busy}
          onFile={(file) => void run(async () => onChange(await adminSession.upload(file, 'food/categories')))}
        />
        {busy && <LoaderCircle className="size-5 animate-spin text-blue-600" />}
      </div>
      <p className="text-xs font-normal text-slate-500">A PNG without a background looks best. JPG, PNG or WebP, up to 5 MB.</p>
      <ActionError error={error} />
    </div>
  )
}
