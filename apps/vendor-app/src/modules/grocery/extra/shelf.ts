import type { CategoryDto, ProductDto, ShelfDto } from '@shared/contracts/grocery'

/** Customers see "Out of stock" on a product when every pack size has none left. */
export const isSoldOut = ({ packs }: Pick<ProductDto, 'packs'>) => packs.every((pack) => pack.stock === 0)

/**
 * What customers would get for a store they cannot open yet, from the seller's own products and the shared
 * categories. The rules are the server's: only products that are switched on, in a category that is shown,
 * and only the categories that have such a product, with their main category.
 */
export function previewShelf(categories: CategoryDto[], products: ProductDto[]): Pick<ShelfDto, 'categories' | 'products'> {
  const shown = new Set(categories.map(({ id }) => id))
  const sold = products.filter((product) => product.isAvailable && shown.has(product.categoryId))
  const used = new Set(sold.map((product) => product.categoryId))
  for (const category of categories) if (category.parentId && used.has(category.id)) used.add(category.parentId)
  return { categories: categories.filter(({ id }) => used.has(id)), products: sold }
}

export type ShelfGroup = { id: string; name: string; rows: { product: ProductDto; sub: string }[] }

/**
 * The products under their main category, in the order the server gives the categories.
 * In each group the products a customer can buy come first, as on the customer's page.
 */
export function groupShelf({ categories, products }: Pick<ShelfDto, 'categories' | 'products'>): ShelfGroup[] {
  const byId = new Map(categories.map((category) => [category.id, category]))
  return categories
    .filter(({ parentId }) => parentId === null)
    .map(({ id, name }) => ({
      id,
      name,
      rows: products
        .filter((product) => (byId.get(product.categoryId)?.parentId ?? product.categoryId) === id)
        .map((product) => ({ product, sub: byId.get(product.categoryId)?.parentId ? byId.get(product.categoryId)!.name : '' }))
        .sort((a, b) => Number(isSoldOut(a.product)) - Number(isSoldOut(b.product))),
    }))
    .filter(({ rows }) => rows.length > 0)
}
