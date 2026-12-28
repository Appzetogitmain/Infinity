import { useState, type FormEvent } from 'react'
import { categoriesSchema, categorySchema, type Category } from '@shared/contracts/admin'
import { ApiRequestError } from '@shared/contracts/http'
import { Switch, Text } from '@shared/web-ui'
import { LoadState } from '../shell/Page'
import { adminSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'
import { AdminPage, Section } from './ui'

const field =
  'h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-normal outline-none focus:border-neutral-500'

const fetchCategories = () => adminSession.request('/categories', categoriesSchema)
const slugOf = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function Categories() {
  const state = useLoad(fetchCategories)

  return (
    <AdminPage eyebrow="Catalog" title="Modules Toggle">
      <LoadState {...state}>
        {(categories) => (
          <>
            <AddCategory categories={categories} onAdded={state.reload} />
            <CategoryList categories={categories} onChanged={state.reload} />
          </>
        )}
      </LoadState>
    </AdminPage>
  )
}

function AddCategory({ categories, onAdded }: { categories: Category[]; onAdded: () => void }) {
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await adminSession.request('/categories', categorySchema, {
        method: 'POST',
        body: { name, slug: slugOf(name), ...(parentId ? { parentId } : {}) },
      })
      setName('')
      onAdded()
    } catch (reason) {
      const fields = reason instanceof ApiRequestError ? reason.fieldErrors : undefined
      setError(Object.values(fields ?? {})[0] ?? (reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Add a category" note="A main category, or a subcategory under one">
      <form onSubmit={submit} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Under
          <select value={parentId} onChange={(e) => setParentId(e.target.value)} className={field}>
            <option value="">Nothing (main category)</option>
            {categories
              .filter((category) => !category.parentId)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="h-10 rounded-lg bg-neutral-900 px-5 text-sm font-medium text-white disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {error && <Text tone="danger">{error}</Text>}
    </Section>
  )
}

function CategoryList({ categories, onChanged }: { categories: Category[]; onChanged: () => void }) {
  const [error, setError] = useState<string>()

  const toggle = (category: Category, isActive: boolean) =>
    adminSession
      .request(`/categories/${category.id}`, categorySchema, {
        method: 'PATCH',
        body: { isActive },
      })
      .then(
        () => {
          setError(undefined)
          onChanged()
        },
        (reason: Error) => setError(reason.message)
      )

  const [query, setQuery] = useState('')
  const found = (category: Category) => category.name.toLowerCase().includes(query.toLowerCase())
  const rows = categories
    .filter((category) => !category.parentId)
    .flatMap((parent) => [parent, ...categories.filter((c) => c.parentId === parent.id)])
    .filter(found)

  return (
    <Section title="All categories" note="Switching one off hides it without deleting it">
      <input
        aria-label="Search categories"
        placeholder="Search categories..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className={`${field} w-full max-w-xs`}
      />
      {error && <Text tone="danger">{error}</Text>}
      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 text-[11px] tracking-wider text-neutral-500 uppercase">
            <tr>
              {['#', 'Name', 'Type', 'Module', 'Active'].map((heading) => (
                <th key={heading} className="px-4 py-3 font-semibold">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((category, index) => (
              <tr key={category.id} className="border-t border-neutral-100 hover:bg-neutral-50">
                <td className="px-4 py-3 text-neutral-500 tabular-nums">{index + 1}</td>
                <td className={`px-4 py-3 font-medium ${category.parentId ? 'pl-10' : ''}`}>
                  {category.name}
                </td>
                <td className="px-4 py-3 text-neutral-500">{category.parentId ? 'Sub' : 'Main'}</td>
                <td className="px-4 py-3 text-neutral-500">{category.module}</td>
                <td className="px-4 py-3">
                  <Switch
                    label={`${category.name} is active`}
                    checked={category.isActive}
                    onChange={(isActive) => void toggle(category, isActive)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="px-4 py-8 text-center text-sm text-neutral-500">No categories found.</p>}
      </div>
    </Section>
  )
}
