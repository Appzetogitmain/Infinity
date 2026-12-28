import { useState } from 'react'
import { View } from 'react-native'
import { farmVisitSchema } from '@shared/contracts/pet-care/livestock'
import type { FarmOffer, FarmVisitDto } from '@shared/contracts/pet-care/livestock'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { AskForm, LastLook, Vets } from './LivestockAsk'
import type { Wanted } from './LivestockAsk'
import { stateWords, visitName, whenWords } from './LivestockParts'
import type { Again } from './LivestockParts'
import { FarmVisit } from './LivestockVisit'
import type { FeatureProps } from './features'
import { Body, Btn, Failed, Header, Loading, Notice, Press, SectionHead, StatusPill, Words, box, icons, text } from './parts'

const visitsSchema = z.array(farmVisitSchema)
const fetchVisits = () => api('/pet-care/farm-visits', visitsSchema)
type Route =
  | { name: 'ask'; again?: Again }
  | { name: 'vets'; wanted: Wanted; sameVet: string | undefined }
  | { name: 'last'; wanted: Wanted; offer: FarmOffer }
  | { name: 'visit'; id: string }

/** Livestock services (M08-F15): a registered vet comes to the farm. There is a herd here, and no pet profile. */
export function LivestockPages({ user, address, startId, onAddress, onBack, onChanged }: FeatureProps) {
  const { pages, open, back, reset } = usePages<Route>()
  /** Counts the changes, so that the list below is read again at once. */
  const [changes, setChanges] = useState(0)
  const changed = () => {
    setChanges((now) => now + 1)
    return onChanged()
  }
  const visit = (id: string, onLeave: () => void) => (
    <FarmVisit id={id} onAgain={(again) => open({ again, name: 'ask' })} onBack={onLeave} onChanged={changed} user={user} />
  )
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'visit':
        return visit(page.id, back)
      case 'ask': {
        const { again } = page
        return <AskForm address={address} again={again} onAddress={onAddress} onBack={back} onNext={(wanted) => open({ name: 'vets', sameVet: again?.isSameVet ? again.visit.provider.id : undefined, wanted })} user={user} />
      }
      case 'vets':
        // Read again on the way back, because a price may have changed.
        return <Vets key={String(isInFront)} onBack={back} onPick={(offer) => open({ name: 'last', offer, wanted: page.wanted })} sameVet={page.sameVet} wanted={page.wanted} />
      case 'last':
        return (
          <LastLook
            offer={page.offer}
            onBack={back}
            onDone={async (id) => {
              reset({ id, name: 'visit' })
              await changed()
            }}
            wanted={page.wanted}
          />
        )
    }
  }
  return (
    <Stack
      back={back}
      first={() => (startId ? visit(startId, onBack) : <Visits key={changes} onAsk={() => open({ name: 'ask' })} onBack={onBack} onOpen={(id) => open({ id, name: 'visit' })} />)}
      onClose={onBack}
      pages={pages}
      show={show}
    />
  )
}

function Visits({ onAsk, onOpen, onBack }: { onAsk: () => void; onOpen: (id: string) => void; onBack: () => void }) {
  const { data, error, reload } = useLoad(fetchVisits, 15_000, 'pet-care/farm-visits')
  return (
    <>
      <Header onBack={onBack} title="Farm animals" />
      <Body>
        <View style={box.card}>
          <Words style={text.strong}>A registered vet comes to your farm</Words>
          <Words>For cattle, buffaloes, goats, sheep, poultry and others: health visits, vaccination, breeding support and advice. You see the visit fee, the travel fee and the travel time before you ask.</Words>
          <Btn icon={icons.plus} label="Ask for a visit" onPress={onAsk} />
        </View>
        <Words style={text.small}>This is for care only. Animals are not bought or sold here.</Words>
        {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
          <>
            <SectionHead title="Your visits" />
            {data.length === 0 && <Notice body="Visits you ask for are kept here, with the treatment and the waiting periods for milk and meat." icon={icons.paw} title="No visits yet" />}
            {data.map((visit) => <VisitCard key={visit.id} onPress={() => onOpen(visit.id)} visit={visit} />)}
          </>
        )}
      </Body>
    </>
  )
}

const VisitCard = ({ visit, onPress }: { visit: FarmVisitDto; onPress: () => void }) => (
  <Press accessibilityLabel={`${visitName(visit)}, ${stateWords[visit.status].label}`} onPress={onPress} style={box.card}>
    <Words style={text.strong}>{visitName(visit)}</Words>
    <Words>{visit.provider.name} · {whenWords(visit)}</Words>
    <View style={box.between}>
      <Words style={[text.strong, box.fill]}>{visit.duePaise > 0 ? `${rupees(visit.duePaise)} to pay` : rupees(visit.totalPaise)}</Words>
      <StatusPill label={stateWords[visit.status].label} tone={stateWords[visit.status].tone} />
    </View>
  </Press>
)
