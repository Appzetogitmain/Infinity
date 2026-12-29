import { useState } from 'react'
import { z } from 'zod'
import { api } from '../../api'
import { messageOf } from '../../kit/useLoad'
import { Btn, Field, Sheet, Stars, Words, text } from './parts'

/** What the customer thinks of the app. An admin reads it under Grocery's reports. */
export function FeedbackSheet({ onClose }: { onClose: () => void }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const send = async () => {
    setBusy(true)
    setError('')
    try {
      await api('/grocery/feedback', z.unknown(), { body: { category: 'Grocery', comment: comment.trim(), rating }, method: 'POST' })
      setSent(true)
    } catch (e) {
      setError(messageOf(e))
    }
    setBusy(false)
  }

  return (
    <Sheet
      footer={sent ? <Btn label="Close" onPress={onClose} /> : <Btn busy={busy} disabled={!rating} label="Send feedback" onPress={() => void send()} />}
      onClose={onClose}
      title="Your feedback"
    >
      {sent ? (
        <Words>Thank you. We have received it.</Words>
      ) : (
        <>
          <Words>How do you like ordering groceries here?</Words>
          <Stars onPick={setRating} size={34} value={rating} />
          <Field label="Comment (optional)" maxLength={2000} multiline onChangeText={setComment} value={comment} />
          {error !== '' && <Words style={text.error}>{error}</Words>}
        </>
      )}
    </Sheet>
  )
}
