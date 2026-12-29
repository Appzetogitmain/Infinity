import { useCallback, useEffect } from 'react'
import { BackHandler } from 'react-native'
import { homeServiceStateNames } from '@shared/contracts/home-services'
import type { HomeServiceState, HsJob } from '@shared/contracts/home-services'
import { ApiRequestError } from '@shared/contracts/http'
import { Box, Fill, Row, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { rupees, showWhen, whatIn } from './model'

export const path = '/home-services/partner'

/** The back button of the phone. */
export function useBack(onBack: () => void) {
  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack()
      return true
    })
    return () => button.remove()
  }, [onBack])
}

/** Runs one change at a time and says how it went. Answers whether it worked. */
export function useAct() {
  const say = useSay()
  const [busy, run] = useBusy()
  const act = useCallback(
    async (action: () => Promise<unknown>, done = '') => {
      let worked = false
      await run(async () => {
        try {
          await action()
          worked = true
          if (done) say(done, 'success')
        } catch (error) {
          say((error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error))
        }
      })
      return worked
    },
    [run, say]
  )
  return { act, busy }
}

const toneOf = (status: HomeServiceState) => (status === 'completed' ? 'success' : status.startsWith('cancelled') ? 'danger' : status === 'assigned' ? 'info' : 'warning')

export function JobCard({ job, onPress }: { job: HsJob; onPress: () => void }) {
  const now = useNow(60_000)
  return (
    <Box onPress={onPress}>
      <Row>
        <Fill>
          <Strong>{showWhen(job.scheduledAt, now)}</Strong>
        </Fill>
        <Tag label={homeServiceStateNames[job.status]} tone={toneOf(job.status)} />
      </Row>
      <Text>{whatIn(job)}</Text>
      <Row>
        <Fill>
          <Text tone="muted">{`${job.customerName} · ${job.area}`}</Text>
        </Fill>
        <Strong>{`You get ${rupees(job.earnPaise)}`}</Strong>
      </Row>
    </Box>
  )
}
