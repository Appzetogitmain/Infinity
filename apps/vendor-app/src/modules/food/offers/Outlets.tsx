import { useCallback, useState } from 'react'
import { ownedRestaurantSchema } from '@shared/contracts/food'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { ChevronRight, Plus, Store } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../../api'
import { colors } from '../../../theme'
import { Box, Button, Card, Empty, Failed, Fill, Heading, Loading, Page, Row, Strong, Tag, Text, Thumb, useSay } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { hoursSummary } from '../model'
import { useBack } from '../more/shared'
import type { MoreProps } from '../more/shared'
import { AddOutlet } from './AddOutlet'
import { approvals, dayOf, percentOf, placeOf } from './model'
import { Line, Tags } from './parts'

const listSchema = z.array(ownedRestaurantSchema)
const fetchMine = () => api('/food/partner/restaurants', listSchema)

type Open = { name: 'add' } | { name: 'outlet'; id: string }

/**
 * Every restaurant of this owner: where it is, whether an admin approved it and whether it is open now.
 * A tap shows its details, and "Add outlet" sends one more for approval.
 * From the details the owner can switch this phone to that outlet.
 */
export function Outlets({ shop, onBack, onChoose, onShopsChanged }: MoreProps & { onChoose: (id: string) => void; onShopsChanged: () => Promise<void> }) {
  const say = useSay()
  const { data, error, reload } = useLoad(fetchMine, 60_000, 'food-outlets')
  const [open, setOpen] = useState<Open>()
  const close = useCallback(() => setOpen(undefined), [])
  useBack(open ? close : onBack)

  if (open?.name === 'add') {
    const added = (outlet: OwnedRestaurantDto) => {
      close()
      say(`${outlet.name} was sent for approval.`, 'success')
      void reload()
      void onShopsChanged()
    }
    return <AddOutlet from={shop} onAdded={added} onBack={close} />
  }
  const chosen = open?.name === 'outlet' ? data?.find(({ id }) => id === open.id) : undefined
  if (chosen) return <Details isCurrent={chosen.id === shop.id} onBack={close} onChoose={onChoose} outlet={chosen} />

  return (
    <Page onBack={onBack} onRefresh={reload} title="Outlets">
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Heading>{data.length === 1 ? '1 outlet' : `${data.length} outlets`}</Heading>
          {data.length === 0 ? (
            <Empty icon={Store}>No outlets yet.</Empty>
          ) : (
            data.map((outlet) => (
              <OutletCard isCurrent={outlet.id === shop.id} key={outlet.id} onOpen={() => setOpen({ id: outlet.id, name: 'outlet' })} outlet={outlet} />
            ))
          )}
          <Button icon={Plus} label="Add outlet" onPress={() => setOpen({ name: 'add' })} />
          <Text size="caption" tone="muted">An admin approves a new outlet before it can take orders.</Text>
        </>
      )}
    </Page>
  )
}

/** Approval, then what customers find: open or closed, or switched off by an admin. */
function Status({ outlet, isCurrent }: { outlet: OwnedRestaurantDto; isCurrent: boolean }) {
  const [label, tone] = approvals[outlet.status]
  return (
    <Tags>
      <Tag label={label} tone={tone} />
      {outlet.status !== 'approved' ? null : !outlet.isActive ? (
        <Tag label="Switched off by an admin" tone="danger" />
      ) : (
        <Tag label={outlet.isOpen ? 'Open now' : 'Closed now'} tone={outlet.isOpen ? 'success' : 'neutral'} />
      )}
      {isCurrent && <Tag label="Open on this phone" tone="info" />}
    </Tags>
  )
}

function OutletCard({ outlet, isCurrent, onOpen }: { outlet: OwnedRestaurantDto; isCurrent: boolean; onOpen: () => void }) {
  return (
    <Box onPress={onOpen}>
      <Row>
        <Thumb icon={Store} image={photoUrl(outlet.coverImage)} size={52} />
        <Fill>
          <Strong>{outlet.name}</Strong>
          <Text size="caption" tone="muted">{placeOf(outlet) || outlet.addressLine}</Text>
        </Fill>
        <ChevronRight color={colors.textMuted} size={18} />
      </Row>
      <Status isCurrent={isCurrent} outlet={outlet} />
      {outlet.status === 'rejected' && outlet.rejectionReason ? <Text size="caption" tone="danger">{outlet.rejectionReason}</Text> : null}
    </Box>
  )
}

function Details({ outlet, isCurrent, onBack, onChoose }: {
  outlet: OwnedRestaurantDto
  isCurrent: boolean
  onBack: () => void
  onChoose: (id: string) => void
}) {
  return (
    <Page onBack={onBack} title={outlet.name}>
      <Box>
        <Status isCurrent={isCurrent} outlet={outlet} />
        {outlet.status === 'pending' && <Text tone="muted">An admin is checking this outlet. It takes orders after it is approved.</Text>}
        {outlet.status === 'rejected' && <Text tone="danger">{outlet.rejectionReason || 'An admin did not accept this outlet.'}</Text>}
        {outlet.status === 'approved' && outlet.isActive && !outlet.isOpen && outlet.closedReason ? <Text tone="muted">{outlet.closedReason}</Text> : null}
        <Text tone="muted">
          {isCurrent
            ? 'This is the outlet you are working with now.'
            : outlet.status === 'rejected'
              ? 'Open this outlet to correct its details and send them again.'
              : 'Open this outlet to see its orders, menu and settings.'}
        </Text>
        {!isCurrent && <Button label="Open this outlet" onPress={() => onChoose(outlet.id)} />}
      </Box>
      <Card title="Where it is">
        <Line label="Address" value={outlet.addressLine} />
        <Line label="Area" value={outlet.area} />
        <Line label="City" value={outlet.city} />
        <Line label="State" value={outlet.state} />
        <Line label="Pincode" value={outlet.pincode} />
      </Card>
      <Card title="Owner and contact">
        <Line label="Owner" value={outlet.ownerName} />
        <Line label="Phone" value={outlet.phone} />
      </Card>
      <Card title="Food and licences">
        <Line label="Cuisines" value={outlet.cuisines.join(', ')} />
        <Line label="Food" value={outlet.isPureVeg ? 'Only vegetarian' : 'Vegetarian and non-vegetarian'} />
        <Line label="FSSAI licence" value={outlet.fssaiNumber} />
        <Line label="GST number" value={outlet.gstNumber} />
        <Line label="Menu prices include GST" value={outlet.priceIncludesGst ? 'Yes' : 'No'} />
      </Card>
      <Card title="Working">
        <Line label="Opening hours" value={hoursSummary(outlet.openingHours)} />
        <Line label="Cooking time" value={`${outlet.prepMinutes} min`} />
        <Line label="Delivers up to" value={outlet.serviceRadiusKm === null ? 'The platform limit' : `${outlet.serviceRadiusKm} km`} />
        <Line label="Commission" value={percentOf(outlet.commissionBps)} />
        <Line label="Added on" value={dayOf(outlet.createdAt)} />
      </Card>
    </Page>
  )
}
