import { useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import {
  PARTNER_DOCUMENT_MAX_MB,
  cleanNumber,
  numberProblem,
  partnerDocumentSchema,
  serviceNames,
} from '@shared/contracts/partners'
import type { DocumentRule, PartnerDocumentDto } from '@shared/contracts/partners'
import { Camera, CircleCheck, FileText } from 'lucide-react-native'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { canPickPdf, pickFile } from '../pickFile'
import type { Picked } from '../pickFile'
import { colors, fs } from '../theme'
import { Button, Fill, Input, Row, Sheet, Strong, Text, useNow } from '../ui'
import { postForm } from '../upload'
import { messageOf, useBusy } from '../useLoad'
import { maskDay, paperState, todayInIndia } from './model'
import type { Asked, PaperState } from './model'

const states: Record<PaperState, string> = {
  approved: 'Approved',
  expired: 'Expired',
  missing: 'Not added',
  pending: 'Added',
  rejected: 'Send again',
}

/** A line for each paper that is asked for, with what was sent. `marked` shows which are still needed. */
export function Papers({ asked, documents, marked, onSend }: {
  asked: readonly Asked[]
  documents: readonly PartnerDocumentDto[]
  /** The keys the form complained about. */
  marked: readonly string[]
  onSend: (rule: DocumentRule) => void
}) {
  const today = todayInIndia(useNow(60_000))
  return (
    <View>
      {asked.map(({ rule, services }) => {
        const sent = documents.find((one) => one.key === rule.key)
        const state = paperState(sent, today)
        const isDone = state === 'pending' || state === 'approved'
        const isWrong = state === 'rejected' || state === 'expired' || (state === 'missing' && marked.includes(rule.key))
        const about = sent
          ? [states[state], sent.number, sent.expiresOn ? `valid until ${sent.expiresOn}` : ''].filter(Boolean).join(' · ')
          : [rule.isRequired ? 'Required' : 'Optional', services.length ? `for ${services.map((service) => serviceNames[service]).join(', ')}` : ''].filter(Boolean).join(' · ')
        const action = !sent ? 'Add' : isDone ? 'Change' : 'Add again'
        return (
          <View key={rule.key} style={styles.line}>
            <Row>
              <View style={[styles.icon, isDone && styles.iconDone, isWrong && styles.iconWrong]}>
                {isDone ? <CircleCheck color={colors.white} size={18} /> : rule.photoOnly ? <Camera color={isWrong ? colors.danger : colors.accent} size={18} /> : <FileText color={isWrong ? colors.danger : colors.accent} size={18} />}
              </View>
              <Fill>
                <Strong>{rule.label}</Strong>
                <Text size="caption" tone={isWrong ? 'danger' : 'muted'}>{about}</Text>
              </Fill>
              {state !== 'approved' && (
                <Pressable
                  accessibilityLabel={`${action} ${rule.label}`}
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => onSend(rule)}
                  style={({ pressed }) => [styles.action, isDone && styles.actionDone, pressed && styles.pressed]}
                >
                  <NativeText style={[styles.actionText, isDone && styles.actionTextDone]}>{action}</NativeText>
                </Pressable>
              )}
            </Row>
            {rule.hint !== '' && !isDone && <Text size="caption" tone="muted">{rule.hint}</Text>}
            {sent?.status === 'rejected' && <Text size="caption" tone="danger">{sent.rejectionReason}</Text>}
          </View>
        )
      })}
    </View>
  )
}

type Errors = Partial<Record<'file' | 'number' | 'expiresOn' | 'form', string>>

/** What the empty number field of a paper asks for. */
const numberPrompts: Record<string, string> = {
  aadhaar: 'Enter the last 4 digits only',
  fssai: 'Enter the 14-digit number',
  gst: 'Enter your GST number',
  pan: 'Enter your PAN number',
}

/** The panel for one paper: its number, its last day and the file. Give it to the page's `overlay`. */
export function PaperSheet({ rule, sent, onClose, onSent }: {
  rule: DocumentRule
  sent: PartnerDocumentDto | undefined
  onClose: () => void
  onSent: (document: PartnerDocumentDto) => void
}) {
  const [number, setNumber] = useState(sent?.number ?? '')
  const [expiresOn, setExpiresOn] = useState(sent?.expiresOn ?? '')
  const [file, setFile] = useState<Picked>()
  const [errors, setErrors] = useState<Errors>({})
  const [busy, run] = useBusy()
  const takesPdf = canPickPdf && !rule.photoOnly
  const words = takesPdf ? 'a JPG or PNG photo, or a PDF' : 'a JPG or PNG photo'

  const choose = () =>
    pickFile(takesPdf ? 'image/jpeg,image/png,application/pdf' : 'image/jpeg,image/png', (picked) => {
      // Checked here only to save a wasted upload. The server checks the file itself again.
      const problem = picked.size > PARTNER_DOCUMENT_MAX_MB * 1024 * 1024 ? `The file is larger than ${PARTNER_DOCUMENT_MAX_MB} MB.` : ''
      setFile(problem ? undefined : picked)
      setErrors((now) => ({ ...now, file: problem }))
    })

  const send = () => {
    const cleaned = cleanNumber(number)
    const found: Errors = {}
    if (rule.asksNumber) {
      const wrong = cleaned ? numberProblem(rule.key, cleaned) : `Enter the ${rule.numberLabel || `${rule.label} number`}.`
      if (wrong) found.number = wrong
    }
    if (rule.asksExpiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) found.expiresOn = 'Enter the last day it is valid, as 2027-03-31.'
    if (!file) found.file = rule.photoOnly ? 'Add the photo first.' : 'Add the file first.'
    setErrors(found)
    if (!file || Object.keys(found).length) return
    void run(async () => {
      const form = new FormData()
      form.append('key', rule.key)
      form.append('number', rule.asksNumber ? cleaned : '')
      form.append('expiresOn', rule.asksExpiry ? expiresOn : '')
      // On a phone this is { uri, name, type }, which React Native reads the file from.
      form.append('file', file.part as never)
      try {
        onSent(await postForm('/partner/signup/documents', partnerDocumentSchema, form))
      } catch (error) {
        const fields = error instanceof ApiRequestError ? (error.fieldErrors ?? {}) : {}
        const known: Errors = { expiresOn: fields.expiresOn, file: fields.file, number: fields.number }
        setErrors(known.expiresOn || known.file || known.number ? known : { form: fields.key ?? messageOf(error) })
      }
    })
  }

  return (
    <Sheet onClose={onClose} title={rule.label}>
      {rule.hint !== '' && <Text tone="muted">{rule.hint}</Text>}
      {rule.asksNumber && (
        <Input
          autoCapitalize="characters"
          error={errors.number}
          keyboardType={rule.key === 'aadhaar' || rule.key === 'fssai' ? 'number-pad' : 'default'}
          label={rule.numberLabel || `${rule.label} number`}
          maxLength={rule.key === 'aadhaar' ? 4 : 40}
          onChangeText={setNumber}
          placeholder={numberPrompts[rule.key] ?? 'Enter the number on the paper'}
          value={number}
        />
      )}
      {rule.asksExpiry && (
        <Input
          error={errors.expiresOn}
          keyboardType="number-pad"
          label="Valid until (year-month-day)"
          maxLength={10}
          onChangeText={(text) => setExpiresOn(maskDay(text))}
          placeholder="Enter as 2027-03-31"
          value={expiresOn}
        />
      )}
      <Button
        disabled={busy}
        icon={rule.photoOnly || !canPickPdf ? Camera : FileText}
        label={file ? 'Choose another' : rule.photoOnly || !canPickPdf ? 'Add a photo' : 'Choose a file'}
        onPress={choose}
        tone="soft"
      />
      <Text size="caption" tone="muted">{file ? file.name : `Send ${words}, up to ${PARTNER_DOCUMENT_MAX_MB} MB.`}</Text>
      {errors.file ? <Text size="caption" tone="danger">{errors.file}</Text> : null}
      {errors.form ? <Text tone="danger">{errors.form}</Text> : null}
      <Button busy={busy} label="Save" onPress={send} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 12, height: 36, justifyContent: 'center', width: 36 },
  iconDone: { backgroundColor: colors.success },
  iconWrong: { backgroundColor: colors.dangerSoft },
  line: { borderBottomColor: colors.border, borderBottomWidth: 1, gap: 4, paddingVertical: 12 },
  action: { backgroundColor: colors.primary, borderRadius: 18, justifyContent: 'center', minHeight: 36, paddingHorizontal: 16 },
  actionDone: { backgroundColor: colors.soft },
  actionText: { color: colors.white, fontSize: fs.secondary, fontWeight: '600' },
  actionTextDone: { color: colors.accent },
  pressed: { opacity: 0.6 },
})
