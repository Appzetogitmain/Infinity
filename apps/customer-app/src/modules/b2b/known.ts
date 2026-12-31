import { b2bProductPageSchema } from '@shared/contracts/b2b'
import type { B2bProduct, B2bSort } from '@shared/contracts/b2b'
import { api } from '../../api'
import { recall, remember } from '../../kit/useLoad'

export const productKey = (id: string) => `b2b-product-${id}`
/** A list has everything the page of a product shows, so that page opens at once. */
export const keepProducts = (products: readonly B2bProduct[]) => products.forEach((product) => remember(productKey(product.id), product))

/** The first page of a list of products, as it is kept. */
export type Listed = { query?: string; products: B2bProduct[]; page: number; hasMore: boolean; error: string }
const listKey = (query: string) => `b2b-products-${query}`
export const knownList = (query: string) => recall<Listed>(listKey(query))

type Asked = { q?: string; sort: B2bSort; category?: string | undefined; maxMoq?: number | undefined; deals?: boolean | undefined }
export const queryOf = ({ q = '', sort, category, maxMoq, deals }: Asked) =>
  [`q=${encodeURIComponent(q)}`, `sort=${sort}`, category && `category=${category}`, maxMoq && `maxMoq=${maxMoq}`, deals && 'deals=1'].filter(Boolean).join('&')

export async function fetchProducts(query: string, page: number) {
  const next = await api(`/b2b/products?${query}&page=${page}`, b2bProductPageSchema)
  keepProducts(next.products)
  if (!page) remember(listKey(query), { error: '', hasMore: next.hasMore, page: 0, products: next.products, query } satisfies Listed)
  return next
}

/** Loads the lists the first page leads to, once and one after the other. A failure does not matter: the page asks again. */
export async function prepareLists(categories: readonly string[]) {
  for (const query of [...categories.slice(0, 8).map((category) => queryOf({ category, sort: 'popular' })), queryOf({ sort: 'newest' })]) {
    if (!knownList(query)) await fetchProducts(query, 0).catch(() => {})
  }
}
