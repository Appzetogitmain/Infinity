import { View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { BookPage } from './Book'
import { Home, SalonsPage } from './Home'
import { MarketPage } from './Market'
import { NavBar } from './NavBar'
import { Loading, Page, Sized, box } from './parts'
import { ProfilePage } from './Profile'
import { PurchasePage, PurchasesPage } from './Purchases'
import { SalonPage } from './SalonPage'
import { ShopPage } from './Shop'
import { BeautyProvider, useBeauty } from './store'
import type { Route } from './store'
import { MovePage, RepairPage } from './Times'
import { SavedPage, VisitPage, VisitsPage } from './Visits'

/** What only the app around it knows: the pages for the place and the notifications. */
type Around = { unread: number; onLocation: (event: GestureResponderEvent) => void; onNotifications: (event: GestureResponderEvent) => void }

/** Beauty, Salon & Spa (M11) for customers. Opens from the Beauty card on the home page. */
export function BeautyModule({ user, onClose, ...around }: Around & { user: User; onClose: () => void }) {
  return (
    <BeautyProvider onClose={onClose} user={user}>
      <Page isStill>
        <Sized>
          <Pages {...around} />
        </Sized>
      </Page>
    </BeautyProvider>
  )
}

function Pages(around: Around) {
  const { pages, back, onClose, book, open } = useBeauty()
  const show = (page: Route, isInFront: boolean) => {
    if (page.name !== 'addresses' && page.name !== 'new-address') return showPage(page, isInFront)
    if (!book) return <Loading />
    if (page.name === 'new-address') return <NewAddress back={back} book={book} />
    return <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} />
  }
  return (
    <>
      <View style={box.page}>
        <Stack isStill back={back} first={(isInFront) => <Home isInFront={isInFront} {...around} />} onClose={onClose} pages={pages} show={(page, isInFront) => <View style={box.page}>{show(page, isInFront)}</View>} />
      </View>
      <NavBar />
    </>
  )
}

function showPage(page: Exclude<Route, { name: 'addresses' }>, isInFront: boolean) {
  switch (page.name) {
    case 'salon':
      return <SalonPage id={page.id} />
    case 'book':
      return <BookPage picks={page.picks} salon={page.salon} />
    case 'visit':
      return <VisitPage id={page.id} isInFront={isInFront} problem={page.problem} />
    case 'move':
      return <MovePage id={page.id} isLong={page.isLong} />
    case 'repair':
      return <RepairPage itemId={page.id} service={page.service} />
    case 'shop':
      return <ShopPage pick={page.pick} salon={page.salon} start={page.tab} />
    case 'purchase':
      return <PurchasePage id={page.id} isInFront={isInFront} problem={page.problem} />
    case 'purchases':
      return <PurchasesPage isInFront={isInFront} />
    case 'market':
      return <MarketPage isInFront={isInFront} />
    case 'salons':
      return <SalonsPage path={page.path} />
    case 'profile':
      return <ProfilePage />
    case 'visits':
      return <VisitsPage isInFront={isInFront} />
    case 'saved':
      return <SavedPage isInFront={isInFront} />
  }
}
