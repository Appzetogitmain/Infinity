import type { AppointmentDto } from '@shared/contracts/beauty'
import { Button, Box, Fill, Row, Strong, Tag, Text } from '../../ui'
import { dateOf, isLive, isWaiting, rupees, showDay, showTime, statusNames, statusTone } from './model'
import { useToday } from './parts'

/** One visit in a list. A visit that waits for the salon can be accepted here. */
export function VisitCard({ visit, withDay = false, busy = false, onOpen, onAccept }: { visit: AppointmentDto; withDay?: boolean; busy?: boolean; onOpen: () => void; onAccept?: () => void }) {
  const today = useToday()
  const items = visit.items.filter(isLive)
  const people = [...new Set(items.map(({ staff }) => staff.name))].join(', ')
  return (
    <Box alert={isWaiting(visit)} onPress={onOpen}>
      <Row>
        <Fill>
          <Strong>{withDay ? `${showDay(dateOf(visit.startAt), today)}, ` : ''}{showTime(visit.startAt)} – {showTime(visit.endAt)}</Strong>
        </Fill>
        <Tag label={statusNames[visit.status]} tone={statusTone(visit.status)} />
      </Row>
      <Text>{visit.customer.name || 'Customer'}{visit.isWalkIn ? ' · Walk-in' : ''}{visit.isRepair ? ' · Free repair' : ''}{visit.place === 'home' ? ' · At home' : ''}</Text>
      <Text size="caption" tone="muted">{items.map(({ name, option }) => `${name} (${option})`).join(', ')} · {people}</Text>
      <Text size="caption" tone="muted">#{visit.number} · {rupees(visit.totalPaise)}{visit.duePaise ? ` · ${rupees(visit.duePaise)} to collect` : ''}</Text>
      {onAccept && isWaiting(visit) && <Button busy={busy} label={visit.status === 'requested' ? 'Accept' : 'Accept the new time'} onPress={onAccept} />}
    </Box>
  )
}
