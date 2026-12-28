import { useCallback, useState } from 'react'
import { membershipSchema } from '@shared/contracts/fitness'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { UserPlus, Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Loading, Row, SearchBox, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { describeMember, inGroup, memberGroups, plural, rupees, showDay } from './model'
import type { MemberGroup } from './model'

const listSchema = z.array(membershipSchema)

export function Members({ venue, first = 'current', onOpen, onAdd }: { venue: OwnedVenueDto; first?: MemberGroup; onOpen: (id: string) => void; onAdd?: (() => void) | undefined }) {
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/members`, listSchema), [venue.id])
  const { data, error, reload } = useLoad(load, 60_000, `fitness:members:${venue.id}`)
  const [group, setGroup] = useState<MemberGroup>(first)
  const [search, setSearch] = useState('')
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const wanted = search.trim().toLowerCase()
  const shown = data.filter((member) => inGroup(member, group) && `${member.customer.name} ${member.customer.phone}`.toLowerCase().includes(wanted))
  return (
    <>
      {onAdd && <Button icon={UserPlus} label="Add a member" onPress={onAdd} />}
      <SearchBox label="Search by name or phone" onChange={setSearch} value={search} />
      <Choices label="Show" onPress={setGroup} options={memberGroups} value={group} />
      {shown.length === 0 && <Empty icon={Users}>No members here.</Empty>}
      {shown.map((member) => {
        const [label, tone] = describeMember(member.status)
        return (
          <Box key={member.id} onPress={() => onOpen(member.id)}>
            <Row>
              <Fill>
                <Strong>{member.customer.name}</Strong>
                <Text size="caption" tone="muted">+91 {member.customer.phone}</Text>
              </Fill>
              <Tag label={label} tone={tone} />
            </Row>
            <Text>{member.plan.name} · {rupees(member.totalPaise)}{member.paymentStatus === 'offline' ? ' at the desk' : ''}</Text>
            <Text size="caption" tone="muted">
              {showDay(member.startDay)} to {showDay(member.endDay)}
              {member.daysLeft ? ` · ${plural(member.daysLeft, 'day')} left` : ''}
            </Text>
            {member.freeze && <Text size="caption" tone="muted">Frozen {showDay(member.freeze.from)} to {showDay(member.freeze.to)}</Text>}
          </Box>
        )
      })}
    </>
  )
}
