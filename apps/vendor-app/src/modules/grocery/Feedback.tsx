import { useState } from 'react'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Input, Page, Text } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'

const stars = [['1', '1 ★'], ['2', '2 ★'], ['3', '3 ★'], ['4', '4 ★'], ['5', '5 ★']] as const

/** What the seller thinks of the app. An admin reads it under Grocery's reports. */
export function FeedbackPage({ onBack }: { onBack: () => void }) {
  const [rating, setRating] = useState<(typeof stars)[number][0]>()
  const [comment, setComment] = useState('')
  const [failed, setFailed] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, run] = useBusy()

  const send = () =>
    run(async () => {
      setFailed('')
      try {
        await api('/grocery/feedback', z.unknown(), {
          body: { category: 'Grocery seller', comment: comment.trim(), rating: Number(rating) },
          method: 'POST',
        })
        setSent(true)
      } catch (e) {
        setFailed(messageOf(e))
      }
    })

  return (
    <Page onBack={onBack} title="Send feedback">
      <Box>
        {sent ? (
          <Text>Thank you. We have received it.</Text>
        ) : (
          <>
            <Choices label="How is selling here?" onPress={setRating} options={stars} value={rating} />
            <Input label="Comment (optional)" maxLength={2000} multiline onChangeText={setComment} value={comment} />
            {failed !== '' && <Text tone="danger">{failed}</Text>}
            <Button busy={busy} disabled={!rating} label="Send" onPress={() => void send()} />
          </>
        )}
      </Box>
    </Page>
  )
}
