import { createContext, useCallback, useContext, useEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useLoad } from '../../kit/useLoad'
import { itemsOf } from './model'
import { fetchBanners, fetchCategories, fetchShelf, fetchShelves, fetchStores, forgetShelves, keepShop, lastShop } from './shelves'
import type { Place } from './shelves'
import { useGrocery } from './store'

/** How many stores the pages look into. ponytail: one request for each; a search for products on the server would need one. */
export const NEAR = 8
/** How often the open page asks for what an admin or a store changed. ponytail: Food is told at once by /food/changes; Grocery has no such route yet. */
const REPEAT = 30_000

/** The place of the address the customer chose. The same object as long as the place is the same. */
export function usePlace(): Place | undefined {
  const { latitude, longitude } = useGrocery().address?.location ?? {}
  return useMemo(() => (latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }), [latitude, longitude])
}

function useShopState(isOn: boolean) {
  const place = usePlace()
  const repeat = isOn ? REPEAT : 0
  const last = useMemo(() => lastShop(place), [place])
  const loadStores = useCallback(() => fetchStores(place), [place])
  const stores = useLoad(loadStores, repeat, `grocery:stores:${place?.latitude},${place?.longitude}`)
  const categories = useLoad(fetchCategories, repeat, 'grocery:categories')
  const banners = useLoad(fetchBanners, repeat, 'grocery:banners')

  const known = stores.data ?? last?.stores
  const mainId = known?.[0]?.id ?? ''
  const loadMain = useCallback(() => (mainId ? fetchShelf(mainId) : Promise.resolve(undefined)), [mainId])
  const main = useLoad(loadMain, repeat, mainId && `grocery:shelf:${mainId}`)
  const live = main.data?.store.id === mainId ? main.data : undefined
  const shelf = live ?? last?.shelves.find(({ store }) => store.id === mainId)

  // The other stores come after the first one is on the screen.
  const otherIds = shelf ? (known ?? []).slice(1, NEAR).filter(({ isOpen }) => isOpen).map(({ id }) => id).join() : ''
  const loadOthers = useCallback(() => fetchShelves(otherIds ? otherIds.split(',') : []), [otherIds])
  const others = useLoad(loadOthers, repeat * 4, otherIds && `grocery:shelves:${otherIds}`)
  const near = useMemo(() => (shelf ? [shelf, ...(otherIds ? (others.data ?? last?.shelves.filter(({ store }) => otherIds.includes(store.id)) ?? []) : [])] : []), [last, otherIds, others.data, shelf])
  const items = useMemo(() => itemsOf(near), [near])

  // Only what the server said now is kept for the next time.
  const fresh = live && stores.data
  useEffect(() => {
    if (place && fresh && categories.data && banners.data) keepShop({ banners: banners.data, categories: categories.data, place, shelves: near, stores: fresh })
  }, [banners.data, categories.data, fresh, near, place])

  const reload = async () => {
    forgetShelves()
    await Promise.all([stores.reload(), categories.reload(), banners.reload()])
    await Promise.all([main.reload(), others.reload()])
  }
  return {
    banners: banners.data ?? last?.banners ?? [],
    categories: categories.data ?? last?.categories ?? [],
    error: (!stores.data && stores.error) || (!live && main.error) || '',
    isLoading: (stores.isLoading && !known) || (mainId !== '' && !shelf && !main.error),
    items,
    /** The shelves of the near open stores, the nearest first. */
    near,
    reload,
    shelf,
    stores: known ?? [],
  }
}

const ShopContext = createContext<ReturnType<typeof useShopState> | undefined>(undefined)

/**
 * What the customer can buy at the chosen address: the stores, what the nearest open one sells (`shelf`), what all
 * near ones sell (`items`), and the categories and banners of the admin. `isOn` is false while nobody looks at it.
 */
export const ShopProvider = ({ isOn, children }: { isOn: boolean; children: ReactNode }) => (
  <ShopContext value={useShopState(isOn)}>{children}</ShopContext>
)

export function useShop() {
  const shop = useContext(ShopContext)
  if (!shop) throw new Error('useShop is used outside the loaded grocery module.')
  return shop
}
