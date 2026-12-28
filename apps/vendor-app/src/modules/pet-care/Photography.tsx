import { useCallback, useState } from 'react'
import { shootCardSchema } from '@shared/contracts/pet-care/photography'
import type { ShootCard, ShootPackage } from '@shared/contracts/pet-care/photography'
import { Camera, Clock, Images, Package } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Choices, Empty, Failed, Fill, Loading, MenuRow, Page, Row, Strong, Tag, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { rupees, showDay, showTime, timeLeft } from './model'
import { PackageForm, Packages, Portfolio } from './PhotographyOffers'
import { isLate, stageOf } from './PhotographyParts'
import { ShootPage } from './PhotographyShoot'
import { HoursPage } from './Services'

type Route = { name: 'list' } | { name: 'shoot'; id: string } | { name: 'packages' } | { name: 'package'; item?: ShootPackage } | { name: 'portfolio' } | { name: 'hours' }

export function PhotographyWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'shoot' } : { name: 'list' }, onBack)
  if (page.name === 'shoot') return <ShootPage id={page.id} onBack={back} onChanged={onChanged} path={path} />
  if (page.name === 'packages') return <Packages onBack={back} onOpen={(item) => open(item ? { item, name: 'package' } : { name: 'package' })} path={path} />
  if (page.name === 'package') return <PackageForm item={page.item} onBack={back} path={path} provider={provider} />
  if (page.name === 'portfolio') return <Portfolio onBack={back} path={path} />
  if (page.name === 'hours') return <HoursPage onBack={back} path={path} provider={provider} />
  return <List onBack={onBack} onOpen={open} path={path} />
}

/** What waits for the photographer comes first, and there the late ones. */
const rank = (shoot: ShootCard) => (isLate(shoot) ? 0 : shoot.stage === 'asked' ? 1 : 2)

function List({ path, onBack, onOpen }: { path: string; onBack: () => void; onOpen: (page: Route) => void }) {
  const load = useCallback(() => api(`${path}/photography/shoots`, z.array(shootCardSchema)), [path])
  const { data, error, reload } = useLoad(load, 15_000, `${path}/photography/shoots`)
  const [isPast, setPast] = useState(false)
  const now = useNow()
  const shown = (data ?? []).filter(({ stage }) => (stage === 'over' || stage === 'delivered') === isPast)
  if (!isPast) shown.sort((a, b) => rank(a) - rank(b) || a.startsAt.localeCompare(b.startsAt))
  return (
    <Page onBack={onBack} onRefresh={reload} title="Photo sessions">
      <Box>
        <MenuRow icon={Package} onPress={() => onOpen({ name: 'packages' })} sub="What you offer, and the price" title="Packages" />
        <MenuRow icon={Images} onPress={() => onOpen({ name: 'portfolio' })} sub="Past work that customers see" title="Portfolio" />
        <MenuRow icon={Clock} onPress={() => onOpen({ name: 'hours' })} sub="When customers can book you" title="Opening hours" />
      </Box>
      <Choices label="Show" onPress={(value) => setPast(value === 'past')} options={[['now', 'Now and coming'], ['past', 'Past']] as const} value={isPast ? 'past' : 'now'} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && shown.length === 0 && <Empty icon={Camera}>{isPast ? 'Finished sessions show here.' : 'No sessions yet. Add a package and some past work, so that owners can find you.'}</Empty>}
      {shown.map((shoot) => (
        <Box alert={shoot.stage === 'asked' || isLate(shoot)} key={shoot.id} onPress={() => onOpen({ id: shoot.id, name: 'shoot' })}>
          <Row>
            <Fill><Strong>{shoot.pet.name}, {shoot.package.name}</Strong></Fill>
            <Tag label={stageOf(shoot)[0]} tone={stageOf(shoot)[1]} />
          </Row>
          <Text>{showTime(shoot.startsAt)}</Text>
          <Text size="caption" tone="muted">{shoot.customer.name || 'Customer'} · {rupees(shoot.totalPaise)}</Text>
          {shoot.replyBy && <Text size="caption" tone="danger">Answer it: {timeLeft(shoot.replyBy, now)}</Text>}
          {shoot.deliverBy && (shoot.stage === 'previews' || shoot.stage === 'editing') && <Text size="caption" tone={isLate(shoot) ? 'danger' : 'muted'}>Photos due {showDay(shoot.deliverBy)}</Text>}
        </Box>
      ))}
    </Page>
  )
}
