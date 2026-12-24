import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { z } from 'zod'
import type { CategoryDto } from '@shared/contracts/grocery'
import { adminCategorySchema } from '@shared/contracts/grocery/products'
import { api } from './parts'

const categoriesSchema = z.array(adminCategorySchema)
export const fetchCategories = () => api('/catalog/categories', categoriesSchema)

/** Each main category followed by its sub-categories. */
export const asTree = <T extends CategoryDto>(categories: T[]) =>
  categories.filter((c) => !c.parentId).flatMap((main) => [main, ...categories.filter((c) => c.parentId === main.id)])

/** "Dairy › Milk" */
export const pathOf = (categories: CategoryDto[], category: CategoryDto) => {
  const parent = categories.find((c) => c.id === category.parentId)
  return parent ? `${parent.name} › ${category.name}` : category.name
}

export const CategoryOptions = ({ categories }: { categories: CategoryDto[] }) =>
  asTree(categories).map((category) => (
    <option key={category.id} value={category.id}>
      {pathOf(categories, category)}
    </option>
  ))

/** What was typed, once the typing stops for a moment, so not every letter is a request. */
export function useSettled(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value.trim()), 300)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

/** Like useLoad, for a list whose filters change: the answer to an older question never replaces a newer one. */
export function useList<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const latest = useRef(0)
  const reload = useCallback(() => {
    const turn = ++latest.current
    return fetcher().then(
      (result) => {
        if (turn !== latest.current) return
        setData(result)
        setError(undefined)
      },
      (reason: Error) => {
        if (turn === latest.current) setError(reason.message)
      }
    )
  }, [fetcher])
  useEffect(() => void reload(), [reload])
  return { data, error, reload }
}

/** The pages of a list that the server splits. */
export function Pages({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / size))
  if (last === 1 && page === 1) return null
  const arrow = 'rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40'
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
      <span>{total.toLocaleString('en-IN')} rows</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(Math.min(page - 1, last))} className={arrow}>
          <ChevronLeft className="size-4" />
        </button>
        <span className="font-medium text-slate-700">
          {page} / {last}
        </span>
        <button type="button" aria-label="Next page" disabled={page >= last} onClick={() => onPage(page + 1)} className={arrow}>
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
