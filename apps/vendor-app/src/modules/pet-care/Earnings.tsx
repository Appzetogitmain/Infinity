import { useCallback } from 'react'
import { earningsSchema } from '@shared/contracts/pet-care/partner'
import { api } from '../../api'
import { Box, Failed, Heading, Loading, Page, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { rupees, showDay, today } from './model'
import { Line } from './parts'

/** What was earned, what the partner already has in cash, and what our team still pays. */
export function EarningsPage({ path, onBack }: { path: string; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/earnings`, earningsSchema), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Earnings">
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
        <>
          <Box>
            <Text size="title">{rupees(Math.abs(data.duePaise))}</Text>
            <Text tone="muted">{data.duePaise < 0 ? 'you owe us: the commission on the cash you took' : 'we still pay you'}</Text>
          </Box>
          <Box>
            <Line name="Paid by customers for finished work" value={rupees(data.soldPaise)} />
            <Line name="Our commission" value={rupees(-data.commissionPaise)} />
            <Line name="Cash you already have" value={rupees(-data.cashPaise)} />
            <Line name="Paid to you" value={rupees(-data.paidPaise)} />
          </Box>
          <Heading>Payments to you</Heading>
          {data.payouts.length === 0 && <Text tone="muted">Our team pays to your bank or UPI. The payments show here.</Text>}
          {data.payouts.map((payout) => (
            <Box key={payout.id}>
              <Line name={showDay(today(new Date(payout.createdAt)))} strong value={rupees(payout.amountPaise)} />
              <Text size="caption" tone="muted">{[payout.reference, payout.note].filter(Boolean).join(' · ')}</Text>
            </Box>
          ))}
        </>
      )}
    </Page>
  )
}
