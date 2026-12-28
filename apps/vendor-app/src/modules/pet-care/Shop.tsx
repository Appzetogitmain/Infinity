import { useCallback, useState } from 'react'
import { ownedOfferSchema, shopOrderSchema } from '@shared/contracts/pet-care/shop'
import type { ProductDto, ProductInput } from '@shared/contracts/pet-care/shop'
import { ChartColumn, Truck } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, MenuRow, Page, Segment } from '../../ui'
import { useLoad } from '../../useLoad'
import { ShopOrderPage, ShopOrders } from './ShopOrders'
import type { OrderFilter } from './ShopOrders'
import { CataloguePage, OfferPage, Offers, ProductPage } from './ShopProducts'
import { SuggestPage } from './ShopSuggest'
import { ReturnStatsPage, TermsPage } from './ShopTerms'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'

type Route =
  | { name: 'home' | 'catalogue' | 'terms' | 'stats' }
  | { name: 'suggest'; category?: ProductInput['category'] | undefined }
  | { name: 'order' | 'offer'; id: string }
  | { name: 'product'; product: ProductDto }
const ordersSchema = z.array(shopOrderSchema)
const offersSchema = z.array(ownedOfferSchema)

/** The shop of a partner: food (M08-F08) and accessories (M08-F09). */
export function ShopWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'order' } : { name: 'home' }, onBack)
  // Kept here, so that the same list shows again after an order or a product was open.
  const [tab, setTab] = useState<'orders' | 'products'>('orders')
  const [filter, setFilter] = useState<OrderFilter>('new')
  const loadOrders = useCallback(() => api(`${path}/shop/orders`, ordersSchema), [path])
  const loadOffers = useCallback(() => api(`${path}/shop/offers`, offersSchema), [path])
  const orders = useLoad(loadOrders, 15_000)
  const offers = useLoad(loadOffers)
  const openOffer = (id: string) => open({ id, name: 'offer' })

  switch (page.name) {
    case 'order':
      return <ShopOrderPage id={page.id} onBack={back} onChanged={() => Promise.all([orders.reload(), offers.reload(), onChanged()])} path={path} />
    case 'offer':
      return <OfferPage error={offers.error} id={page.id} offers={offers.data} onBack={back} onChanged={offers.reload} path={path} />
    case 'catalogue':
      return <CataloguePage onBack={back} onOpen={(product) => open({ name: 'product', product })} onSuggest={(category) => open({ category, name: 'suggest' })} path={path} />
    case 'product':
      return <ProductPage offers={offers.data ?? []} onBack={back} onChanged={offers.reload} onOffer={openOffer} path={path} product={page.product} />
    case 'suggest':
      return <SuggestPage category={page.category} onBack={back} onDone={(product) => open({ name: 'product', product })} path={path} provider={provider} />
    case 'terms':
      return <TermsPage onBack={back} path={path} />
    case 'stats':
      return <ReturnStatsPage onBack={back} path={path} />
    case 'home':
      return (
        <Page
          onBack={back}
          onRefresh={() => Promise.all([orders.reload(), offers.reload()])}
          tail={<Segment onChange={setTab} options={[['orders', 'Orders', orders.data?.filter(({ status }) => status === 'placed').length ?? 0], ['products', 'Products']]} value={tab} />}
          title="Shop"
        >
          {tab === 'orders' ? (
            <ShopOrders error={orders.error} filter={filter} onFilter={setFilter} onOpen={(id) => open({ id, name: 'order' })} onRetry={() => void orders.reload()} orders={orders.data} />
          ) : (
            <>
              <Box>
                <MenuRow icon={Truck} onPress={() => open({ name: 'terms' })} sub="What it costs, and how long it takes" title="Delivery" />
                <MenuRow icon={ChartColumn} onPress={() => open({ name: 'stats' })} sub="Reasons and sizes of the last 90 days" title="Why things come back" />
              </Box>
              <Offers error={offers.error} offers={offers.data} onAdd={() => open({ name: 'catalogue' })} onOpen={openOffer} onRetry={() => void offers.reload()} />
            </>
          )}
        </Page>
      )
  }
}
