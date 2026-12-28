import { useState } from 'react'
import { View } from 'react-native'
import { sittingSchema } from '@shared/contracts/pet-care/sitting'
import type { SitterOffer, SittingDto } from '@shared/contracts/pet-care/sitting'
import { z } from 'zod'
import { api } from '../../api'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { AskSitting, Sitters, WishForm } from './SittingAsk'
import type { Wish } from './SittingAsk'
import { Sitting } from './SittingOrder'
import { namesOf, sittingWords } from './SittingParts'
import type { FeatureProps } from './features'
import { showTime } from './model'
import { Body, Btn, Failed, Header, Notice, Press, SectionHead, StatusPill, Words, box, icons, text } from './parts'

const listSchema = z.array(sittingSchema)
const fetchSittings = () => api('/pet-care/sittings', listSchema)
type Route = { name: 'sitters'; wish: Wish } | { name: 'ask'; wish: Wish; offer: SitterOffer } | { name: 'sitting'; id: string }

/** Pet sitting (M08-F11): a checked sitter comes to the home of the owner. */
export function SittingPages({ user, pets, pet, address, startId, onAddress, onAddPet, onBack, onChanged }: FeatureProps) {
  const { pages, open, back, home, reset } = usePages<Route>()
  const { data, error, reload } = useLoad(fetchSittings, 20_000, 'pet-care/sittings')
  /** "Look for another sitter" leaves the sitting the app was opened with. */
  const [isSearching, setSearching] = useState(startId === undefined)
  const changed = () => Promise.all([reload(), onChanged()])
  const again = () => {
    setSearching(true)
    home()
  }
  const sitting = (id: string, onClose: () => void) => <Sitting id={id} onAgain={again} onBack={onClose} onChanged={changed} user={user} />
  const show = (page: Route) => {
    switch (page.name) {
      case 'sitters':
        return <Sitters onBack={back} onOpen={(offer) => open({ name: 'ask', offer, wish: page.wish })} wish={page.wish} />
      case 'ask':
        return <AskSitting offer={page.offer} onBack={back} onDone={async (id) => {
          await changed()
          reset({ id, name: 'sitting' })
        }} pets={pets} wish={page.wish} />
      case 'sitting':
        return sitting(page.id, back)
    }
  }
  const first = () => (
    <>
      <Header onBack={onBack} title="Pet sitting" />
      <Body>
        <Words>Your pet stays at home, and a sitter whose police check our team has seen comes to it. You get a report with photos of every visit.</Words>
        {data ? <Mine list={data} onOpen={(id) => open({ id, name: 'sitting' })} /> : error ? <Failed error={error} onRetry={() => void reload()} /> : null}
        {pets.length ? <WishForm address={address} onAddress={onAddress} onNext={(wish) => open({ name: 'sitters', wish })} petId={pet?.id} pets={pets} /> : (
          <>
            <Notice body="The sitter needs to know who they will look after." icon={icons.paw} title="Add your pet first" />
            <Btn icon={icons.plus} label="Add a pet" onPress={onAddPet} />
          </>
        )}
      </Body>
    </>
  )
  return <Stack back={back} first={() => (startId && !isSearching ? sitting(startId, onBack) : first())} onClose={onBack} pages={pages} show={show} />
}

const isOver = ({ status }: SittingDto) => ['completed', 'declined', 'cancelled'].includes(status)
/** What is still going on, then the last ones. */
function Mine({ list, onOpen }: { list: SittingDto[]; onOpen: (id: string) => void }) {
  const shown = [...list.filter((one) => !isOver(one)), ...list.filter(isOver).slice(0, 3)]
  if (!shown.length) return null
  return (
    <>
      <SectionHead title="Your sittings" />
      {shown.map((one) => (
        <Press accessibilityLabel={`Sitting for ${namesOf(one)}`} key={one.id} onPress={() => onOpen(one.id)} style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{namesOf(one)} with {one.sitter.name}</Words>
            <StatusPill label={sittingWords[one.status].label} tone={sittingWords[one.status].tone} />
          </View>
          <Words>From {showTime(one.startsAt).replace(/^T/, 't')}</Words>
        </Press>
      ))}
      <SectionHead title="Ask for a sitter" />
    </>
  )
}
