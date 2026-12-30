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
import { CalendarDays, Camera, Check, ChevronRight, FileText, Hash } from 'lucide-react-native'
import { Image, Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { canPickPdf, pickFile } from '../pickFile'
import type { Picked } from '../pickFile'
import { colors, fs } from '../theme'
import { Sheet, Text, useNow } from '../ui'
import { postForm } from '../upload'
import { messageOf, useBusy } from '../useLoad'
import { hasCalendar, openCalendar } from './calendar'
import { Action, Field } from './fields'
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
export function Papers({ asked, documents, marked, onSend, showServices = false }: {
  asked: readonly Asked[]
  documents: readonly PartnerDocumentDto[]
  /** The keys the form complained about. */
  marked: readonly string[]
  onSend: (rule: DocumentRule) => void
  /** Says which service asks for each paper. */
  showServices?: boolean
}) {
  const today = todayInIndia(useNow(60_000))
  return (
    <View style={styles.list}>
      {asked.map(({ rule, services }, i) => {
        const sent = documents.find((one) => one.key === rule.key)
        const state = paperState(sent, today)
        const isDone = state === 'pending' || state === 'approved'
        const isWrong = state === 'rejected' || state === 'expired' || (state === 'missing' && marked.includes(rule.key))
        const about = sent
          ? [states[state], sent.number, sent.expiresOn ? `valid until ${sent.expiresOn}` : ''].filter(Boolean).join(', ')
          : [showServices ? services.map((service) => serviceNames[service]).join(', ') : '', rule.isRequired ? '' : 'Optional'].filter(Boolean).join(', ')
        const action = !sent ? 'Add' : isDone ? 'Change' : 'Add again'
        const Icon = isDone ? Check : rule.photoOnly ? Camera : FileText
        const hint = sent?.status === 'rejected' ? sent.rejectionReason : isDone ? '' : rule.hint
        return (
          <Pressable
            accessibilityLabel={[state === 'approved' ? rule.label : `${action} ${rule.label}`, about, hint, isWrong && !sent ? 'Needed' : ''].filter(Boolean).join(', ')}
            accessibilityRole="button"
            accessibilityState={{ disabled: state === 'approved' }}
            disabled={state === 'approved'}
            key={rule.key}
            onPress={() => onSend(rule)}
            style={({ pressed }) => [styles.line, i > 0 && styles.lineNext, isWrong && styles.lineWrong, pressed && styles.pressed]}
          >
            <View style={[styles.icon, isDone && styles.iconDone, isWrong && styles.iconWrong]}>
              <Icon color={isDone ? colors.white : isWrong ? colors.danger : colors.textSecondary} size={20} strokeWidth={isDone ? 3 : 2} />
            </View>
            <View style={styles.words}>
              <NativeText style={styles.label}>{rule.label}</NativeText>
              {about !== '' && <NativeText style={[styles.about, isDone && styles.aboutDone, isWrong && styles.aboutWrong]}>{about}</NativeText>}
              {hint !== '' && <NativeText style={[styles.about, sent?.status === 'rejected' && styles.aboutWrong]}>{hint}</NativeText>}
            </View>
            {state !== 'approved' && (isDone ? <ChevronRight color={colors.textMuted} size={20} /> : <NativeText style={styles.action}>{action}</NativeText>)}
          </Pressable>
        )
      })}
    </View>
  )
}

type Errors = Partial<Record<'file' | 'number' | 'expiresOn' | 'form', string | undefined>>

/** What the empty number field of a paper shows. */
const numberExamples: Record<string, string> = {
  aadhaar: 'Last 4 digits only',
  fssai: '14 digits',
  gst: '15 letters and digits',
  pan: '10 letters and digits',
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

  const choose = () =>
    pickFile(takesPdf ? 'image/jpeg,image/png,application/pdf' : 'image/jpeg,image/png', (picked) => {
      // Checked here only to save a wasted upload. The server checks the file itself again.
      const problem = picked.size > PARTNER_DOCUMENT_MAX_MB * 1024 * 1024 ? `The file is larger than ${PARTNER_DOCUMENT_MAX_MB} MB.` : ''
      setFile(problem ? undefined : picked)
      setErrors((now) => ({ ...now, file: problem }))
    })

  const chooseDay = (day: string) => {
    setExpiresOn(day)
    setErrors((now) => ({ ...now, expiresOn: undefined }))
  }

  const send = () => {
    const cleaned = cleanNumber(number)
    const found: Errors = {}
    if (rule.asksNumber) {
      const wrong = cleaned ? numberProblem(rule.key, cleaned) : `Enter the ${rule.numberLabel || `${rule.label} number`}.`
      if (wrong) found.number = wrong
    }
    if (rule.asksExpiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) found.expiresOn = hasCalendar ? 'Choose the last day it is valid.' : 'Enter the last day it is valid, as 2027-03-31.'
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

  const preview = file?.type.startsWith('image/') ? (file.part as { uri?: string }).uri : undefined // only on a phone
  const PickIcon = takesPdf ? FileText : Camera

  return (
    <Sheet onClose={onClose} title={rule.label}>
      {rule.hint !== '' && <Text tone="muted">{rule.hint}</Text>}
      <Pressable
        accessibilityLabel={file ? `${file.name}, choose another` : takesPdf ? 'Choose a file' : 'Add a photo'}
        accessibilityRole="button"
        disabled={busy}
        onPress={choose}
        style={({ pressed }) => [styles.drop, file && styles.dropFull, errors.file ? styles.dropWrong : null, pressed && styles.pressed]}
      >
        {preview ? (
          <Image resizeMode="cover" source={{ uri: preview }} style={styles.preview} />
        ) : (
          <PickIcon color={file ? colors.success : colors.accent} size={28} />
        )}
        <NativeText numberOfLines={1} style={styles.dropTitle}>{file ? file.name : takesPdf ? 'Choose a file' : 'Add a photo'}</NativeText>
        <NativeText style={styles.about}>{file ? 'Tap to choose another' : `${takesPdf ? 'JPG, PNG or PDF' : 'JPG or PNG'}, up to ${PARTNER_DOCUMENT_MAX_MB} MB`}</NativeText>
      </Pressable>
      {errors.file ? <Text tone="danger">{errors.file}</Text> : null}
      {rule.asksNumber && (
        <Field
          autoCapitalize="characters"
          error={errors.number}
          icon={Hash}
          keyboardType={rule.key === 'aadhaar' || rule.key === 'fssai' ? 'number-pad' : 'default'}
          label={rule.numberLabel || `${rule.label} number`}
          maxLength={rule.key === 'aadhaar' ? 4 : 40}
          onChangeText={(text) => {
            setNumber(text)
            setErrors((now) => ({ ...now, number: undefined }))
          }}
          placeholder={numberExamples[rule.key] ?? 'As written on the paper'}
          value={number}
        />
      )}
      {rule.asksExpiry && (
        <View>
          <Field
            error={errors.expiresOn}
            icon={CalendarDays}
            keyboardType="number-pad"
            label="Valid until"
            maxLength={10}
            onChangeText={(text) => chooseDay(maskDay(text))}
            placeholder={hasCalendar ? 'Choose the day' : 'Year-month-day, as 2027-03-31'}
            value={expiresOn}
          />
          {/* On Android the calendar of the phone opens in place of the keyboard. */}
          {hasCalendar && (
            <Pressable accessibilityLabel={`Valid until, ${expiresOn || 'choose the day'}`} accessibilityRole="button" onPress={() => openCalendar(expiresOn, chooseDay)} style={StyleSheet.absoluteFill} />
          )}
        </View>
      )}
      <Action busy={busy} label={busy ? 'Saving' : 'Save'} onPress={send} problem={errors.form ?? ''} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  list: { borderColor: colors.border, borderRadius: 18, borderWidth: 1.5, overflow: 'hidden' },
  line: { alignItems: 'center', flexDirection: 'row', gap: 13, minHeight: 68, paddingHorizontal: 14, paddingVertical: 12 },
  lineNext: { borderTopColor: colors.border, borderTopWidth: 1 },
  lineWrong: { backgroundColor: '#FFF7F7' },
  icon: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 13, height: 42, justifyContent: 'center', width: 42 },
  iconDone: { backgroundColor: colors.success },
  iconWrong: { backgroundColor: colors.dangerSoft },
  words: { flex: 1, gap: 1 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  about: { color: colors.textSecondary, fontSize: fs.secondary, lineHeight: 17 },
  aboutDone: { color: '#047857' },
  aboutWrong: { color: colors.danger },
  action: { color: colors.accent, fontSize: fs.card, fontWeight: '700' },

  drop: { alignItems: 'center', backgroundColor: colors.surface, borderColor: '#B8C0CC', borderRadius: 16, borderStyle: 'dashed', borderWidth: 1.5, gap: 4, justifyContent: 'center', minHeight: 132, padding: 16 },
  dropFull: { borderColor: colors.success, borderStyle: 'solid' },
  dropWrong: { borderColor: colors.danger },
  dropTitle: { color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 21, maxWidth: '100%' },
  preview: { borderRadius: 10, height: 120, width: '100%' },
})
