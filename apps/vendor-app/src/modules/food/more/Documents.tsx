import { useCallback, useState } from 'react'
import { DOCUMENT_MAX_MB, requiredDocumentSchema, uploadDocumentSchema } from '@shared/contracts/food/documents'
import type { DocumentFileKind, DocumentStatus, RequiredDocumentDto } from '@shared/contracts/food/documents'
import { ApiRequestError } from '@shared/contracts/http'
import { FileText, Upload } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../../api'
import { Box, Button, Empty, Failed, Fill, Input, Loading, Page, Row, Sheet, Strong, Tag, Text, useNow } from '../../../ui'
import { messageOf, useBusy, useLoad } from '../../../useLoad'
import { dayLabel, indianDay, maskDay, useBack, when } from './shared'
import type { MoreProps } from './shared'
import { canPickFile, pickFile, postForm } from './upload'
import type { PickedFile } from './upload'

const listSchema = z.array(requiredDocumentSchema)
const statuses: Record<DocumentStatus, readonly [string, 'warning' | 'success' | 'danger']> = {
  approved: ['Approved', 'success'],
  pending: ['Waiting for review', 'warning'],
  rejected: ['Rejected', 'danger'],
}
/** What the server keeps: it reads the bytes, so another kind of file is refused there as well. */
const fileTypes: Record<DocumentFileKind, string[]> = { image: ['image/jpeg', 'image/png'], pdf: ['application/pdf'] }
const fileWords: Record<DocumentFileKind, string> = { image: 'a JPG or PNG photo', pdf: 'a PDF' }
const typesOf = (kinds: DocumentFileKind[]) => kinds.flatMap((kind) => fileTypes[kind])
const wordsOf = (kinds: DocumentFileKind[]) => kinds.map((kind) => fileWords[kind]).join(' or ')

/**
 * The papers Infinity asks of a restaurant, and where each one stands. A paper can be sent from a browser,
 * where there is a file chooser. On a phone the page only shows the list, and says so.
 */
export function Documents({ shop, onBack }: MoreProps) {
  const load = useCallback(() => api(`/food/partner/restaurants/${shop.id}/documents`, listSchema), [shop.id])
  const { data, error, reload } = useLoad(load, 0, `food-documents-${shop.id}`)
  const [sending, setSending] = useState<RequiredDocumentDto>()
  const close = useCallback(() => setSending(undefined), [])
  useBack(sending ? close : onBack)
  const today = indianDay(useNow(60_000))
  const missing = data?.filter((row) => row.isRequired && row.document?.status !== 'approved' && row.document?.status !== 'pending').length ?? 0

  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        sending && (
          <SendSheet
            key={sending.typeId}
            onClose={close}
            onSent={async () => {
              await reload()
              close()
            }}
            row={sending}
            shopId={shop.id}
          />
        )
      }
      title="Documents"
    >
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : data.length === 0 ? (
        <Empty icon={FileText}>No documents are asked for right now.</Empty>
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Text tone="muted">
            {missing === 0
              ? `Every required document of ${shop.name} is sent.`
              : `${missing} required ${missing === 1 ? 'document is' : 'documents are'} still to send for ${shop.name}.`}
          </Text>
          {!canPickFile && (
            <Box>
              <Text>Upload from the partner web page for now.</Text>
              <Text size="caption" tone="muted">This app cannot choose a file on a phone yet. What you send there shows here.</Text>
            </Box>
          )}
          {data.map((row) => (
            <Paper key={row.typeId} onSend={canPickFile ? () => setSending(row) : undefined} row={row} today={today} />
          ))}
        </>
      )}
    </Page>
  )
}

function Paper({ row, today, onSend }: { row: RequiredDocumentDto; today: string; onSend: (() => void) | undefined }) {
  const sent = row.document
  const [label, tone] = sent ? statuses[sent.status] : (['Not uploaded', 'neutral'] as const)
  const hasExpired = !!sent?.expiresOn && sent.expiresOn < today
  return (
    <Box alert={sent?.status === 'rejected'}>
      <Row>
        <Fill>
          <Strong>{row.name}</Strong>
          <Text size="caption" tone="muted">{row.isRequired ? 'Required' : 'Optional'}{row.description ? ` · ${row.description}` : ''}</Text>
        </Fill>
        <Tag label={label} tone={tone} />
      </Row>
      {sent?.status === 'rejected' && <Text tone="danger">{sent.rejectionReason || 'The admin did not accept it. Send it again.'}</Text>}
      {sent?.number ? <Text size="caption">Number: {sent.number}</Text> : null}
      {sent?.expiresOn ? (
        <Text size="caption" tone={hasExpired ? 'danger' : 'body'}>
          {hasExpired ? 'Expired on' : 'Valid until'} {dayLabel(sent.expiresOn, true)}
        </Text>
      ) : null}
      {sent ? (
        <Text size="caption" tone="muted">{sent.fileName} · sent {when(sent.uploadedAt)}</Text>
      ) : (
        <Text size="caption" tone="muted">Send {wordsOf(row.allowedKinds)}, up to {DOCUMENT_MAX_MB} MB.</Text>
      )}
      {onSend && (
        <Button
          icon={Upload}
          label={!sent ? 'Upload' : sent.status === 'rejected' || hasExpired ? 'Upload again' : 'Replace'}
          onPress={onSend}
          tone={!sent || sent.status === 'rejected' || hasExpired ? 'primary' : 'soft'}
        />
      )}
    </Box>
  )
}

type Errors = Partial<Record<'file' | 'number' | 'expiresOn' | 'form', string>>

/** The form for one paper: its number, its last day and the file. Only reached in a browser. */
function SendSheet({ shopId, row, onClose, onSent }: { shopId: string; row: RequiredDocumentDto; onClose: () => void; onSent: () => Promise<void> }) {
  const [number, setNumber] = useState(row.document?.number ?? '')
  const [expiresOn, setExpiresOn] = useState(row.document?.expiresOn ?? '')
  const [file, setFile] = useState<PickedFile>()
  const [errors, setErrors] = useState<Errors>({})
  const [busy, run] = useBusy()
  const allowed = typesOf(row.allowedKinds)

  const choose = () =>
    pickFile(allowed.join(','), (picked) => {
      // Checked here only to save a wasted upload. The server checks the file itself again.
      const problem =
        picked.size > DOCUMENT_MAX_MB * 1024 * 1024 ? `The file is larger than ${DOCUMENT_MAX_MB} MB.`
        : picked.type && !allowed.includes(picked.type) ? `Choose ${wordsOf(row.allowedKinds)}.`
        : ''
      setFile(problem ? undefined : picked)
      setErrors((now) => ({ ...now, file: problem }))
    })

  const send = () => {
    const checked = uploadDocumentSchema.safeParse({ expiresOn, number, typeId: row.typeId })
    const found: Errors = {}
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        if (issue.path[0] === 'expiresOn') found.expiresOn = 'Write the date as year-month-day, such as 2027-03-31.'
        else if (issue.path[0] === 'number') found.number = 'The number is too long.'
        else found.form = issue.message
      }
    }
    if (!file) found.file = 'Choose a file.'
    setErrors(found)
    if (!checked.success || !file) return
    void run(async () => {
      const form = new FormData()
      form.append('typeId', checked.data.typeId)
      form.append('number', checked.data.number)
      form.append('expiresOn', checked.data.expiresOn)
      form.append('file', file)
      try {
        await postForm(`/food/partner/restaurants/${shopId}/documents`, z.unknown(), form)
        await onSent()
      } catch (error) {
        // The server names the field that is wrong, with words that can be shown.
        const fields = error instanceof ApiRequestError ? (error.fieldErrors ?? {}) : {}
        const known: Errors = { expiresOn: fields.expiresOn, file: fields.file, number: fields.number }
        setErrors(known.expiresOn || known.file || known.number ? known : { form: fields.typeId ?? messageOf(error) })
      }
    })
  }

  return (
    <Sheet onClose={onClose} title={row.name}>
      {row.description ? <Text tone="muted">{row.description}</Text> : null}
      <Input error={errors.number} label="Number on the document (if it has one)" maxLength={40} onChangeText={setNumber} value={number} />
      <Input
        error={errors.expiresOn}
        keyboardType="number-pad"
        label="Valid until (year-month-day). Leave empty if it has no end."
        maxLength={10}
        onChangeText={(text) => setExpiresOn(maskDay(text))}
        placeholder="2027-03-31"
        value={expiresOn}
      />
      <Button disabled={busy} icon={FileText} label={file ? 'Choose another file' : 'Choose a file'} onPress={choose} tone="soft" />
      {file ? <Text size="caption">{file.name}</Text> : <Text size="caption" tone="muted">Send {wordsOf(row.allowedKinds)}, up to {DOCUMENT_MAX_MB} MB.</Text>}
      {errors.file ? <Text size="caption" tone="danger">{errors.file}</Text> : null}
      {errors.form ? <Text tone="danger">{errors.form}</Text> : null}
      <Text size="caption" tone="muted">An admin checks it after you send it.{row.document ? ' It takes the place of the one you sent before.' : ''}</Text>
      <Button busy={busy} label="Send for review" onPress={send} />
    </Sheet>
  )
}
