import { useMemo } from 'react'
import { View } from 'react-native'
import type { User } from '../../auth'
import { Stack, usePages } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { AppointmentPage, AppointmentsPage } from './Appointments'
import { BookPage } from './Book'
import { DoctorPage, PlacePage } from './Details'
import { Home } from './Home'
import { box } from './parts'
import { HealthcareContext } from './store'
import type { Route } from './store'

/** Healthcare & Medical (M06) for customers: find a doctor and book an appointment. */
export function HealthcareModule({ user, onClose }: { user: User; onClose: () => void }) {
  const { pages, open, back, reset } = usePages<Route>()
  const value = useMemo(() => ({ back, onClose, open, reset, user }), [back, onClose, open, reset, user])
  return (
    <HealthcareContext value={value}>
      <Page>
        <View style={box.page}>
          <Stack back={back} first={() => <Home />} onClose={onClose} pages={pages} show={(page, isInFront) => <View style={box.page}>{showPage(page, isInFront)}</View>} />
        </View>
      </Page>
    </HealthcareContext>
  )
}

function showPage(page: Route, isInFront: boolean) {
  switch (page.name) {
    case 'doctor':
      return <DoctorPage id={page.id} />
    case 'place':
      return <PlacePage id={page.id} />
    case 'book':
      return <BookPage doctor={page.doctor} startAt={page.startAt} />
    case 'appointment':
      return <AppointmentPage id={page.id} isInFront={isInFront} problem={page.problem} />
    case 'appointments':
      return <AppointmentsPage isInFront={isInFront} />
  }
}
