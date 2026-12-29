import { partnerSignupSchema } from '@shared/contracts/partners'
import { api } from '../../api'
import { Box, Button, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'

const fetchPapers = async () => (await api('/partner/signup', partnerSignupSchema)).applications.find(({ service }) => service === 'fitness') ?? null

/** Papers that were sent back while the gym waits: without them it cannot be approved. */
export function PapersProblem({ onOpen }: { onOpen: () => void }) {
  const { data } = useLoad(fetchPapers, 60_000)
  if (data?.status !== 'rejected') return null
  return (
    <Box alert>
      <Strong>Your papers need a correction</Strong>
      <Text tone="danger">{data.rejectionReason}</Text>
      <Button label="Correct them in My services" onPress={onOpen} />
    </Box>
  )
}
