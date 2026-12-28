import type { User } from '../../auth'
import { Stack } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { BookPage } from './Book'
import { Home } from './Home'
import { SalonPage } from './SalonPage'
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
  const { pages, back, onClose } = useBeauty()
  return <Stack back={back} first={(isInFront) => <Home isInFront={isInFront} />} onClose={onClose} pages={pages} show={show} />
}

function show(page: Route, isInFront: boolean) {
  switch (page.name) {
    case 'salon':
      return <SalonPage id={page.id} />
    case 'book':
      return <BookPage picks={page.picks} salon={page.salon} />
    case 'visit':
      return <VisitPage id={page.id} isInFront={isInFront} />
    case 'move':
      return <MovePage id={page.id} />
    case 'repair':
      return <RepairPage itemId={page.id} service={page.service} />
    case 'visits':
      return <VisitsPage isInFront={isInFront} />
    case 'saved':
      return <SavedPage isInFront={isInFront} />
  }
}
