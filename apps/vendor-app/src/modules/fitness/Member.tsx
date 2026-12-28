import { useCallback, useState } from 'react'
import { membershipSchema } from '@shared/contracts/fitness'
import { visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { api } from '../../api'
import { Box, Button, Failed, Fill, Input, Loading, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { dayOf, describeMember, plural, rupees, showDay } from './model'

/** One membership, and ending it. */
export function MemberPage({ venue, id, canEnd, onBack }: { venue: OwnedVenueDto; id: string; canEnd: boolean; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}/members/${id}`
  const load = useCallback(() => api(path, membershipSchema), [path])
  const { data: member, error, reload } = useLoad(load)
  const say = useSay()
  const [busy, run] = useBusy()
  const [isEnding, setIsEnding] = useState(false)
  const [isEntering, setIsEntering] = useState(false)
  const [reason, setReason] = useState('')
  if (!member) return <Page onBack={onBack} title="Member">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>

  const end = () =>
    run(async () => {
      try {
        const { refundPaise } = await api(`${path}/end`, membershipSchema, { body: { reason }, method: 'POST' })
        say(`Ended. ${rupees(refundPaise)} goes back to the member.`, 'success')
        setIsEnding(false)
      } catch (e) {
        say(messageOf(e))
      }
      await reload()
    })
  /** Without a phone at hand. The same checks as with a code, and the reason is written down. */
  const letIn = () =>
    run(async () => {
      try {
        await api(`${path}/check-in`, visitSchema, { body: { reason }, method: 'POST' })
        say(`${member.customer.name} is checked in.`, 'success')
        setIsEntering(false)
        setReason('')
      } catch (e) {
        say(messageOf(e))
      }
    })
  const [label, tone] = describeMember(member.status)
  const line = (name: string, value: string) => (
    <Row>
      <Fill>
        <Text tone="muted">{name}</Text>
      </Fill>
      <Strong>{value}</Strong>
    </Row>
  )
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        isEntering ? (
          <Sheet onClose={() => setIsEntering(false)} title={`Let ${member.customer.name} in without a code?`}>
            <Text tone="muted">Check who it is first. Your name and the reason are kept.</Text>
            <Input label="Reason, such as phone at home" maxLength={300} onChangeText={setReason} value={reason} />
            <Button busy={busy} disabled={reason.trim().length < 3} label="Check in" onPress={() => void letIn()} />
          </Sheet>
        ) : isEnding && (
          <Sheet onClose={() => setIsEnding(false)} title={`End this membership of ${member.customer.name}?`}>
            <Text tone="muted">The member reads your reason and gets the unused days back as money. This cannot be undone.</Text>
            <Input label="Reason" maxLength={300} multiline onChangeText={setReason} value={reason} />
            <Button busy={busy} disabled={reason.trim().length < 3} label="End and refund" onPress={() => void end()} tone="danger" />
          </Sheet>
        )
      }
      title={member.customer.name}
    >
      <Box>
        <Row>
          <Fill>
            <Strong>{member.plan.name}</Strong>
            <Text size="caption" tone="muted">+91 {member.customer.phone}</Text>
          </Fill>
          <Tag label={label} tone={tone} />
        </Row>
        {line('From', showDay(member.startDay))}
        {line('Until', showDay(member.endDay))}
        {member.daysLeft > 0 && line('Left', plural(member.daysLeft, 'day'))}
        {line('Paid', `${rupees(['paid', 'offline'].includes(member.paymentStatus) ? member.totalPaise : 0)}${member.paymentStatus === 'offline' ? ' at the desk' : ''}`)}
        {member.refundPaise > 0 && line('Given back', rupees(member.refundPaise))}
        {member.freeze && line('Frozen', `${showDay(member.freeze.from)} to ${showDay(member.freeze.to)}`)}
        {member.plan.freezeDays > 0 && member.daysLeft > 0 && line('Freeze days left', `${member.freezeDaysLeft} of ${member.plan.freezeDays}`)}
        {member.closedDays > 0 && line('Longer because you were closed', plural(member.closedDays, 'day'))}
        {line('Bought', showDay(dayOf(member.createdAt)))}
      </Box>
      {member.status === 'active' && <Button label="Check in without a code" onPress={() => setIsEntering(true)} tone="soft" />}
      {canEnd && (member.status === 'active' || member.status === 'frozen') && <Button label="End this membership" onPress={() => setIsEnding(true)} tone="danger" />}
    </Page>
  )
}
