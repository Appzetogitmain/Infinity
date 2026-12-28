import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { Loading, Page } from '../../kit/parts'
import { BookPage } from './Book'
import { Home } from './Home'
import { PurchasePage, PurchasesPage } from './Purchases'
import { SalonPage } from './SalonPage'
import { ShopPage } from './Shop'
import { BeautyProvider, useBeauty } from './store'
import type { Route } from './store'
import { MovePage, RepairPage } from './Times'
import { SavedPage, VisitPage, VisitsPage } from './Visits'

/** Beauty, Salon & Spa (M11) for customers. Opens from the Beauty card on the home page. */
export function BeautyModule({ user, onClose }: { user: User; onClose: () => void }) {
  return (
    <BeautyProvider onClose={onClose} user={user}>
      <Page>
        <Pages />
      </Page>
    </BeautyProvider>
  )
}

function Pages() {
  const { pages, back, onClose, book, open } = useBeauty()
  const show = (page: Route, isInFront: boolean) => {
    if (page.name !== 'addresses' && page.name !== 'new-address') return showPage(page, isInFront)
    if (!book) return <Loading />
    if (page.name === 'new-address') return <NewAddress back={back} book={book} />
    return <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} />
  }
  return <Stack back={back} first={(isInFront) => <Home isInFront={isInFront} />} onClose={onClose} pages={pages} show={show} />
}

function showPage(page: Exclude<Route, { name: 'addresses' }>, isInFront: boolean) {
  switch (page.name) {
    case 'salon':
      return <SalonPage id={page.id} />
    case 'book':
      return <BookPage picks={page.picks} salon={page.salon} />
    case 'visit':
      return <VisitPage id={page.id} isInFront={isInFront} />
    case 'move':
      return <MovePage id={page.id} isLong={page.isLong} />
    case 'repair':
      return <RepairPage itemId={page.id} service={page.service} />
    case 'shop':
      return <ShopPage salon={page.salon} />
    case 'purchase':
      return <PurchasePage id={page.id} isInFront={isInFront} />
    case 'purchases':
      return <PurchasesPage isInFront={isInFront} />
    case 'visits':
      return <VisitsPage isInFront={isInFront} />
    case 'saved':
      return <SavedPage isInFront={isInFront} />
  }
}
