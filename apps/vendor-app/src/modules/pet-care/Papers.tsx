import { useState } from 'react'
import { PAPER_MAX_MB, documentNames, documentSchema, possibleDocuments, requiredDocuments } from '@shared/contracts/pet-care/partner'
import type { DocumentDto, DocumentKind, OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { Camera, Upload } from 'lucide-react-native'
import { Box, Button, Fill, Page, Row, Strong, Tag, Text } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { showDay, today } from './model'
import { canPickFile, hasCamera, pickFile, sendFile } from './upload'

const about: Record<DocumentKind, string> = {
  identity: 'Aadhaar, PAN, passport or driving licence of the owner',
  vet_registration: 'The certificate of the State Veterinary Council',
  certificate: 'A grooming, training or handling course, if you did one',
  police_check: 'The police certificate of the person who enters the homes',
  vehicle: 'The registration and insurance of the vehicle',
  shelter_registration: 'The registration of the shelter or the welfare organisation',
  insurance_licence: 'The licence of the insurance company or its agent',
  other: 'Anything else that helps us to know you',
}

/** The papers an admin looks at before customers see this business. */
export function Papers({ provider, papers, onBack, onSent }: { provider: OwnedProviderDto; papers: DocumentDto[]; onBack: () => void; onSent: () => Promise<unknown> }) {
  const needed = requiredDocuments(provider.works)
  const kinds = possibleDocuments(provider.works)
  const [errors, setErrors] = useState<Partial<Record<DocumentKind, string>>>({})
  const [sending, setSending] = useState<DocumentKind>()
  const [busy, run] = useBusy()

  const choose = (kind: DocumentKind, camera = false) =>
    pickFile('image/jpeg,image/png,application/pdf', (file) => {
      if ('size' in file && file.size > PAPER_MAX_MB * 1024 * 1024) return setErrors({ [kind]: `The file is larger than ${PAPER_MAX_MB} MB.` })
      void run(async () => {
        setSending(kind)
        setErrors({})
        try {
          await sendFile(`/pet-care/partner/providers/${provider.id}/documents`, documentSchema, file, { kind })
          await onSent()
        } catch (e) {
          setErrors({ [kind]: messageOf(e) })
        }
        setSending(undefined)
      })
    }, { camera, onError: (message) => setErrors({ [kind]: message }) })

  return (
    <Page onBack={onBack} title="Papers">
      <Text tone="muted">Only our team sees these, never a customer.</Text>
      {!canPickFile && (
        <Box>
          <Strong>We ask you for these papers</Strong>
          <Text tone="muted">This app cannot send files from a phone yet. Our team asks you for them when it looks at your registration.</Text>
        </Box>
      )}
      {canPickFile && provider.approvalStatus === 'approved' && (
        <Text tone="muted">A new {needed.map((kind) => documentNames[kind].toLowerCase()).join(' or ')} goes to our team first. Customers do not see you until it is approved.</Text>
      )}
      {kinds.map((kind) => {
        const paper = papers.find((one) => one.kind === kind)
        const isNeeded = needed.includes(kind)
        return (
          <Box alert={isNeeded && !paper && canPickFile} key={kind}>
            <Row>
              <Fill>
                <Strong>{documentNames[kind]}</Strong>
                <Text size="caption" tone="muted">{about[kind]}</Text>
              </Fill>
              <Tag label={paper ? 'Sent' : isNeeded ? 'Needed' : 'Optional'} tone={paper ? 'success' : isNeeded ? 'warning' : 'neutral'} />
            </Row>
            <Text size="caption" tone="muted">
              {paper ? `${paper.fileName} · ${showDay(today(new Date(paper.uploadedAt)))}` : `${hasCamera ? 'A sharp photo of the whole paper' : 'A JPG or PNG photo or a PDF'}, up to ${PAPER_MAX_MB} MB.`}
            </Text>
            {errors[kind] ? <Text tone="danger">{errors[kind]}</Text> : null}
            {hasCamera && <Button busy={sending === kind} disabled={busy} icon={Camera} label="Take a photo" onPress={() => choose(kind, true)} tone={isNeeded && !paper ? 'primary' : 'soft'} />}
            {canPickFile && (
              <Button
                busy={sending === kind}
                disabled={busy}
                icon={Upload}
                label={hasCamera ? 'From the gallery' : paper ? 'Replace' : 'Choose a file'}
                onPress={() => choose(kind)}
                tone={isNeeded && !paper && !hasCamera ? 'primary' : 'soft'}
              />
            )}
          </Box>
        )
      })}
    </Page>
  )
}
