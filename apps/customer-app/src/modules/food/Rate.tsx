import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { messageOf } from '../../kit/useLoad'
import { Label } from '../../ui'
import { Btn, f, Field, Stars, text, Words } from './parts'

type Said = { rating: number; comment: string }

/** Asks once how an order or a visit was. After that it shows what the customer said. */
export function Rate({ review, question, onSend, onChanged }: { review: Said | null; question: string; onSend: (said: Said) => Promise<unknown>; onChanged: () => Promise<void> }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  // Kept here too, so the card does not ask again when the page cannot be read again.
  const [sent, setSent] = useState<Said | null>(null)
  const shown = review ?? sent

  const submit = async () => {
    setBusy(true)
    setProblem('')
    try {
      const said = { comment: comment.trim(), rating }
      await onSend(said)
      setSent(said)
      await onChanged()
    } catch (e) {
      setProblem(messageOf(e))
    }
    setBusy(false)
  }

  if (shown) {
    return (
      <View style={styles.card}>
        <Label style={styles.strong}>Your rating</Label>
        <Stars size={22} value={shown.rating} />
        {shown.comment !== '' && <Words>{shown.comment}</Words>}
      </View>
    )
  }
  return (
    <View style={styles.card}>
      <Label style={styles.strong}>Rate your experience</Label>
      <Words style={text.small}>{question}</Words>
      <Stars onPick={setRating} size={34} value={rating} />
      {rating > 0 && (
        <>
          <Field
            label="Add a comment (optional)"
            maxLength={500}
            multiline
            onChangeText={setComment}
            placeholder="What did you like, and what not?"
            value={comment}
          />
          {problem !== '' && (
            <View accessibilityLiveRegion="polite">
              <Words style={text.error}>{problem}</Words>
            </View>
          )}
          <Btn busy={busy} label="Submit" onPress={() => void submit()} />
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: f.white, borderColor: f.line, borderRadius: 20, borderWidth: 1, boxShadow: '0px 4px 10px #0000000F', gap: 10, padding: 14 },
  strong: { color: f.text, fontSize: 14, fontWeight: '700', lineHeight: 19 },
})
