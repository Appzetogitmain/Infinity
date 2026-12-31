import { useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { messageOf } from '../../kit/useLoad'
import { t } from '../../language'
import { Label, Text, color, themed } from '../../ui'
import { WalletScreen } from '../../WalletScreen'
import { go } from './doormeets/web/navigate'
import api from './doormeets/web-app/services/api'

/** The wallet of Infinity, with a place for the gift vouchers of Home Service. */
export default function HomeWallet({ from }: { from: { x: number; y: number } }) {
  return <WalletScreen extra={(reload) => <Voucher onAdded={reload} />} from={from} onClose={() => go(-1)} />
}

function Voucher({ onAdded }: { onAdded: () => unknown }) {
  const [code, setCode] = useState('')
  const [isBusy, setBusy] = useState(false)
  const [answer, setAnswer] = useState({ isWrong: false, text: '' })
  const redeem = async () => {
    setBusy(true)
    try {
      const { data } = await api.post('/public/vouchers/redeem', { code: code.trim() })
      setAnswer({ isWrong: false, text: data.message as string })
      setCode('')
      onAdded()
    } catch (error) {
      setAnswer({ isWrong: true, text: messageOf(error) })
    } finally {
      setBusy(false)
    }
  }
  const isOff = isBusy || !code.trim()
  return (
    <View>
      <Label accessibilityRole="header" style={styles.title}>Redeem a voucher</Label>
      <View style={styles.row}>
        <TextInput accessibilityLabel={t('Voucher code')} autoCapitalize="characters" cursorColor={color.brand} onChangeText={(text) => setCode(text.toUpperCase())} placeholder={t('Voucher code')} placeholderTextColor={color.textMuted} style={styles.input} value={code} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: isOff }} disabled={isOff} onPress={() => void redeem()} style={({ pressed }) => [styles.button, (pressed || isOff) && styles.faded]}>
          <Label style={styles.buttonText}>Redeem</Label>
        </Pressable>
      </View>
      {answer.text !== '' && <Text accessibilityLiveRegion="polite" style={[styles.answer, answer.isWrong && styles.wrong]}>{answer.text}</Text>}
    </View>
  )
}

const styles = themed(() => ({
  title: { color: '#00002B', fontSize: 16, fontWeight: '700', marginTop: 26 },
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
  input: { backgroundColor: color.white, borderColor: color.line, borderRadius: 14, borderWidth: 1, color: '#00002B', flex: 1, fontSize: 14, height: 46, paddingHorizontal: 14 },
  button: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 14, height: 46, justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { color: color.white, fontSize: 14, fontWeight: '700' },
  faded: { opacity: 0.5 },
  answer: { color: color.brand, fontSize: 13, marginTop: 8 },
  wrong: { color: '#DC2626' },
}))
