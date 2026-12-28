import { useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { addMoney } from './kit/pay'
import { messageOf } from './kit/useLoad'
import { t } from './language'
import { showRupees, toRupees } from './money'
import { Popup } from './Popup'
import { readSaved } from './storage'
import { Button, Label, color, themed, tone } from './ui'

const quick = ['100', '200', '500', '1000']

/** Popup that asks how much to add to the wallet, and takes the money with Razorpay. */
export function AddMoney({ onClose, onAdded }: { onClose: () => void; onAdded: () => unknown }) {
  const [amount, setAmount] = useState('') // whole rupees
  const [error, setError] = useState('')
  const [isBusy, setBusy] = useState(false)

  const add = async () => {
    const rupees = Number(amount)
    if (rupees < 10 || rupees > 50_000) return setError('Add ₹10 to ₹50,000 at a time.')
    setBusy(true)
    setError('')
    try {
      const user = await readSaved<{ phone: string }>('user')
      await addMoney(rupees * 100, user?.phone ?? '')
      await onAdded()
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  const change = (text: string) => {
    setAmount(toRupees(text))
    setError('')
  }

  return (
    <Popup onClose={onClose} subtitle="How much do you want to add?" title="Add Money">
      <View style={styles.field}>
        <Label style={styles.rupee}>₹</Label>
        <TextInput
          accessibilityLabel={t('Amount in rupees')}
          cursorColor={color.brand}
          keyboardType="number-pad"
          maxFontSizeMultiplier={1.2}
          onChangeText={change}
          placeholder="0"
          placeholderTextColor={tone('#8FA9A3')}
          style={styles.input}
          value={showRupees(amount)}
        />
      </View>

      <View style={styles.quick}>
        {quick.map((value) => {
          const selected = value === amount
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={value}
              onPress={() => change(value)}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                pressed && styles.pressed,
              ]}
            >
              <Label style={[styles.chipText, selected && styles.chipTextSelected]}>
                ₹{showRupees(value)}
              </Label>
            </Pressable>
          )
        })}
      </View>

      <Label accessibilityLiveRegion="polite" numberOfLines={2} style={styles.error}>
        {error}
      </Label>
      <Button busy={isBusy} disabled={amount === ''} label="Add Money" onPress={() => void add()} />
    </Popup>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.7 },
  field: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 62,
    marginTop: 16,
    paddingHorizontal: 16,
  },
  rupee: { color: color.brand, fontSize: 24, fontWeight: '700' },
  input: { color: '#00002B', flex: 1, fontSize: 26, fontWeight: '700', height: 60, padding: 0 },
  quick: { flexDirection: 'row', gap: 8, marginTop: 12 },
  chip: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    height: 40,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: color.brand, borderColor: color.brand },
  chipText: { color: color.brand, fontSize: 13.5, fontWeight: '700' },
  chipTextSelected: { color: color.white },
  error: {
    color: color.error,
    fontSize: 12.5,
    fontWeight: '600',
    marginVertical: 9,
    minHeight: 17,
  },
}))
