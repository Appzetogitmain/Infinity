import { useCallback, useState } from 'react'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { withdrawalOverviewSchema, withdrawalSchema } from '@shared/contracts/grocery/withdrawals'
import type { MethodFieldType, WithdrawalDto, WithdrawalOverview } from '@shared/contracts/grocery/withdrawals'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Strong, Tag, Text } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { useLive } from './live'
import { rupees, showDateOnly } from './model'
import { Wallet } from 'lucide-react-native'

const statuses = {
  requested: ['Waiting for approval', 'neutral'],
  approved: ['Approved, payment to come', 'neutral'],
  paid: ['Paid', 'success'],
  rejected: ['Rejected', 'danger'],
  cancelled: ['Cancelled', 'neutral'],
} as const

const keyboards: Record<MethodFieldType, 'default' | 'number-pad' | 'email-address' | 'phone-pad'> = {
  digits: 'number-pad',
  email: 'email-address',
  phone: 'phone-pad',
  text: 'default',
}

/** An error of the server, with what it said about single fields. */
const whyNot = (error: unknown) =>
  [messageOf(error), ...(error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {}) : [])].join(' ')

/** What the store is owed, asking to be paid, and the requests made before. An admin pays outside the app. */
export function PayoutsPage({ store, onBack }: { store: OwnedStoreDto; onBack: () => void }) {
  const path = `/grocery/partner/stores/${store.id}/withdrawals`
  const load = useCallback(() => api(path, withdrawalOverviewSchema), [path])
  const { data, error, reload } = useLive(load, 60_000)

  return (
    <Page onBack={onBack} onRefresh={reload} title="Payouts">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && error && <Text tone="danger">{error}</Text>}
      {data && (
        <>
          <Box>
            <Money label="Your share of delivered orders" paise={data.earnedPaise} />
            <Money label="Cash you already hold" paise={-data.cashPaise} />
            <Money label="Paid to you" paise={-data.paidPaise} />
            <Money label="Due to you" paise={data.duePaise} strong />
          </Box>
          <Ask key={data.requests[0]?.id} overview={data} path={path} reload={reload} />
          <Heading>Your requests</Heading>
          {data.requests.length === 0 && <Empty icon={Wallet}>You have not asked for a payout yet.</Empty>}
          {data.requests.map((request) => (
            <Request key={request.id} path={path} reload={reload} request={request} />
          ))}
        </>
      )}
    </Page>
  )
}

function Ask({ overview, path, reload }: { overview: WithdrawalOverview; path: string; reload: () => Promise<void> }) {
  const { availablePaise, minWithdrawalPaise, methods } = overview
  const [methodId, setMethodId] = useState(methods[0]?.id ?? '')
  const [amount, setAmount] = useState('')
  const [details, setDetails] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState('')
  const [busy, run] = useBusy()
  const method = methods.find(({ id }) => id === methodId) ?? methods[0]
  const open = overview.requests.some(({ status }) => status === 'requested' || status === 'approved')

  if (open) return <Text tone="muted">You can ask again once your open request is paid, rejected or cancelled.</Text>
  if (!availablePaise) return <Text tone="muted">There is nothing to pay out right now.</Text>
  if (!method) return <Text tone="muted">No way to be paid is set up yet. Please ask support.</Text>
  if (availablePaise < minWithdrawalPaise) {
    return <Text tone="muted">You can ask for a payout from {rupees(minWithdrawalPaise)}.</Text>
  }

  const send = () =>
    run(async () => {
      setFailed('')
      try {
        await api(path, withdrawalSchema, {
          body: {
            amountPaise: Math.round(Number(amount) * 100),
            details: Object.fromEntries(method.fields.map(({ name }) => [name, details[name]?.trim() ?? ''])),
            methodId: method.id,
            note: note.trim(),
          },
          method: 'POST',
        })
        await reload()
      } catch (e) {
        setFailed(whyNot(e))
      }
    })

  return (
    <Box>
      <Strong>Ask for a payout</Strong>
      <Choices label="Paid by" onPress={setMethodId} options={methods.map(({ id, name }) => [id, name] as const)} value={method.id} />
      <Input
        keyboardType="decimal-pad"
        label={`Amount in Rs (up to ${rupees(availablePaise)})`}
        onChangeText={setAmount}
        value={amount}
      />
      {method.fields.map(({ name, type, placeholder, isRequired }) => (
        <Input
          autoCapitalize="none"
          keyboardType={keyboards[type]}
          key={name}
          label={isRequired ? name : `${name} (optional)`}
          maxLength={120}
          onChangeText={(value) => setDetails((now) => ({ ...now, [name]: value }))}
          placeholder={placeholder}
          value={details[name] ?? ''}
        />
      ))}
      <Input label="Note (optional)" maxLength={300} onChangeText={setNote} value={note} />
      {failed !== '' && <Text tone="danger">{failed}</Text>}
      <Button busy={busy} disabled={!(Number(amount) > 0)} label="Ask to be paid" onPress={() => void send()} />
    </Box>
  )
}

function Request({ request, path, reload }: { request: WithdrawalDto; path: string; reload: () => Promise<void> }) {
  const [failed, setFailed] = useState('')
  const [busy, run] = useBusy()
  const [label, tone] = statuses[request.status]
  const cancel = () =>
    run(async () => {
      try {
        await api(`${path}/${request.id}/cancel`, withdrawalSchema, { method: 'POST' })
        await reload()
      } catch (e) {
        setFailed(whyNot(e))
      }
    })

  return (
    <Box>
      <Row>
        <Fill>
          <Strong>{rupees(request.amountPaise)}</Strong>
        </Fill>
        <Tag label={label} tone={tone} />
      </Row>
      <Text size="caption" tone="muted">
        {showDateOnly(request.createdAt)} · {request.payTo.method}
      </Text>
      {request.rejectionReason !== '' && <Text tone="danger">{request.rejectionReason}</Text>}
      {request.reference !== '' && <Text size="caption" tone="muted">Payment reference: {request.reference}</Text>}
      {request.status === 'requested' && <Link disabled={busy} label="Cancel this request" onPress={() => void cancel()} />}
      {failed !== '' && <Text tone="danger">{failed}</Text>}
    </Box>
  )
}

const Money = ({ label, paise, strong = false }: { label: string; paise: number; strong?: boolean }) => (
  <Row>
    <Fill>{strong ? <Strong>{label}</Strong> : <Text>{label}</Text>}</Fill>
    {strong ? <Strong>{rupees(paise)}</Strong> : <Text>{rupees(paise)}</Text>}
  </Row>
)
