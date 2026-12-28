import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { hsBlockTypes, type HsBlock, type HsCategory, type HsService } from '@shared/contracts/home-services'
import { box, Field, IconButton, ImageField, smallButton } from '../../../admin/look'
import { newBlock, newRow, tidyName } from './editorModel'

/** Edits the sections of a page, whatever they hold: texts, pictures, lists and links to a category or a service. */

type Data = Record<string, unknown>
export type Links = { categories: HsCategory[]; services: HsService[] }

/** Kept as they are: the app needs them, but nobody types them. */
const hidden = /^(_?id|slug|order|publicId|createdBy|updatedBy|isDeleted|categoryId|createdAt|updatedAt|__v|breadcrumb|consultantId)$/
const isPicture = /(image|imageUrl|iconUrl|gifUrl|logoUrl|poster)$|^url$/i
const isLong = /(desc|description|mission|^a$|answer|text|note)$/i
const isObject = (value: unknown): value is Data => typeof value === 'object' && value !== null && !Array.isArray(value)

function LinkField({ name, value, links, onChange }: { name: string; value: unknown; links: Links; onChange: (value: string | null) => void }) {
  const rows = /service/i.test(name) ? links.services : links.categories
  return (
    <Field label={/service/i.test(name) ? 'A tap opens this service' : 'A tap opens this category'}>
      <select className={box} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Nothing</option>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>{row.name}</option>
        ))}
      </select>
    </Field>
  )
}

function Value({ name, value, links, onChange }: { name: string; value: unknown; links: Links; onChange: (value: unknown) => void }) {
  const label = links.categories.find((c) => c.id === name)?.name ?? tidyName(name)
  if (/^target(Category|Service)Id$|TargetCategoryId$/.test(name)) return <LinkField name={name} value={value} links={links} onChange={onChange} />
  if (Array.isArray(value)) return <List name={name} label={label} rows={value} links={links} onChange={onChange} />
  if (isObject(value)) {
    return (
      <details className="rounded-xl border border-slate-200 p-4" open={!links.categories.some((c) => c.id === name)}>
        <summary className="cursor-pointer font-semibold text-slate-900">{label}</summary>
        <div className="mt-4">
          <Fields data={value} links={links} onChange={onChange} />
        </div>
      </details>
    )
  }
  if (typeof value === 'boolean') {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> {label}
      </label>
    )
  }
  if (typeof value === 'number') {
    return (
      <Field label={label}>
        <input className={box} type="number" step="any" value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </Field>
    )
  }
  if (value !== null && typeof value !== 'string') return null
  const text = value ?? ''
  if (isPicture.test(name)) return <ImageField label={label} folder="home-services/content" value={text} onChange={onChange} />
  return (
    <Field label={label}>
      {name === 'color' ? (
        <input className="h-11 w-20" type="color" value={text || '#0f766e'} onChange={(e) => onChange(e.target.value)} />
      ) : isLong.test(name) || text.length > 80 ? (
        <textarea className={box} rows={name === 'text' && text.length > 500 ? 20 : 3} value={text} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={box} value={text} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  )
}

export function Fields({ data, links, onChange }: { data: Data; links: Links; onChange: (data: Data) => void }) {
  const change = (key: string, value: unknown) => {
    const next = { ...data, [key]: value }
    // The app opens the page by this name, which is the id here.
    if (/^target(Category|Service)Id$/.test(key) && 'slug' in data) next.slug = next.targetServiceId || next.targetCategoryId || ''
    onChange(next)
  }
  return (
    <div className="space-y-4">
      {Object.entries(data)
        .filter(([key]) => !hidden.test(key))
        .map(([key, value]) => (
          <Value key={key} name={key} value={value} links={links} onChange={(next) => change(key, next)} />
        ))}
    </div>
  )
}

function List({ name, label, rows, links, onChange }: { name: string; label: string; rows: unknown[]; links: Links; onChange: (rows: unknown[]) => void }) {
  const move = (from: number, to: number) => {
    const next = [...rows]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }
  // An order of sections holds names the app knows: they can be moved, not typed.
  const isOrder = name === 'sectionOrder'
  return (
    <fieldset className="rounded-xl border border-slate-200 p-4">
      <legend className="px-1 font-semibold text-slate-900">{label}</legend>
      <div className="space-y-3">
        {rows.map((row, i) => (
          <div key={i} className="flex items-start gap-2 rounded-xl bg-slate-50 p-3">
            <div className="min-w-0 flex-1">
              {isObject(row) ? (
                <Fields data={row} links={links} onChange={(next) => onChange(rows.with(i, next))} />
              ) : isOrder ? (
                <p className="py-1.5 text-sm">{tidyName(String(row))}</p>
              ) : (
                <Value name={/image/i.test(name) ? 'image' : 'text line'} value={row} links={links} onChange={(next) => onChange(rows.with(i, next))} />
              )}
            </div>
            <div className="flex">
              <IconButton icon={ArrowUp} label={`Move ${label} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, i - 1)} />
              <IconButton icon={ArrowDown} label={`Move ${label} ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} />
              {!isOrder && <IconButton icon={Trash2} tone="red" label={`Remove ${label} ${i + 1}`} onClick={() => onChange(rows.filter((_, at) => at !== i))} />}
            </div>
          </div>
        ))}
        {!isOrder && (
          <button type="button" className={smallButton} onClick={() => onChange([...rows, newRow(name, rows)])}>
            <Plus className="inline size-3.5" /> Add
          </button>
        )}
      </div>
    </fieldset>
  )
}

/** The sections on the page of a service. */
export function Blocks({ blocks, links, onChange }: { blocks: HsBlock[]; links: Links; onChange: (blocks: HsBlock[]) => void }) {
  const move = (from: number, to: number) => {
    const next = [...blocks]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => (
        <details key={i} className="rounded-xl border border-slate-200 p-3">
          <summary className="cursor-pointer font-medium">{tidyName(block.type)}</summary>
          <div className="mt-3 space-y-3">
            <Fields data={block.data} links={links} onChange={(data) => onChange(blocks.with(i, { ...block, data }))} />
            <div className="flex">
              <IconButton icon={ArrowUp} label="Move section up" disabled={i === 0} onClick={() => move(i, i - 1)} />
              <IconButton icon={ArrowDown} label="Move section down" disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)} />
              <IconButton icon={Trash2} tone="red" label="Remove section" onClick={() => onChange(blocks.filter((_, at) => at !== i))} />
            </div>
          </div>
        </details>
      ))}
      <select className={box} aria-label="Add a section" value="" onChange={(e) => onChange([...blocks, newBlock(e.target.value as HsBlock['type'])])}>
        <option value="">Add a section…</option>
        {hsBlockTypes.map((type) => (
          <option key={type} value={type}>{tidyName(type)}</option>
        ))}
      </select>
    </div>
  )
}
