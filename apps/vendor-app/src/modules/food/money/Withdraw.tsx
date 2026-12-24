import { useCallback, useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import { withdrawalInputSchema, withdrawalOverviewSchema, withdrawalSchema } from '@shared/contracts/food/withdrawals'
import type { WithdrawalAccountKind, WithdrawalDto, WithdrawalStatus } from '@shared/contracts/food/withdrawals'
import { ApiRequestError } from '@shared/contracts/http'
import { Banknote, HandCoins } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Button, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Segment, Sheet, Strong, Tag, Text, useSay } from '../../../ui'
import { messageOf, useBusy, useLoad } from '../../../useLoad'
import { inForm, rupees } from '../model'
import { useBack, when } from '../more/shared'
import { amountToPaise, maskAccount } from './shared'
import type { MoneyProps } from './shared'

const methods = { bank: 'Bank transfer', cash: 'Cash', upi: 'UPI' } as const
const statuses: Record<WithdrawalStatus, readonly [string, 'info' | 'warning' | 'success' | 'danger' | 'neutral']> = {
  approved: ['Approved, payment on its way', 'info'],
  cancelled: ['Cancelled', 'neutral'],
  paid: ['Paid', 'success'],
  rejected: ['Rejected', 'danger'],
  requested: ['Waiting for approval', 'warning'],
}
const isWaiting = ({ status }: WithdrawalDto) => status === 'requested' || status === 'approved'

/** What is open over the page: the form to ask for a payout, or the question before a request is cancelled. */
type Open = { name: 'ask' } | { name: 'cancel'; request: WithdrawalDto }

/**
 * What is still to be paid to the restaurant, asking for a payout of it, and every request so far.
 * The app moves no money: the platform pays outside it and marks the request as paid. All sums are the server's.
 */
export function Withdraw({ shop, onBack }: MoneyProps) {
  const [open, setOpen] = useState<Open>()
  const close = useCallback(() => setOpen(undefined), [])
  useBack(open ? close : onBack)
  const say = useSay()
  const path = `/food/partner/restaurants/${shop.id}/withdrawals`
  const load = useCallback(() => api(path, withdrawalOverviewSchema), [path])
  const { data, error, reload } = useLoad(load, 60_000)
  const [busy, run] = useBusy()
  const waiting = data?.requests.find(isWaiting)

  const cancel = (request: WithdrawalDto) =>
    void run(async () => {
      try {
        await api(`${path}/${request.id}/cancel`, withdrawalSchema, { method: 'POST' })
        say('Your request was cancelled.', 'success')
      } catch (e) {
        // An admin may have answered it a moment ago. The list then shows that.
        say(messageOf(e))
      }
      close()
      await reload()
    })

  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open?.name === 'ask' && data ? (
          <AskSheet
            availablePaise={data.availablePaise}
            onClose={close}
            onSent={() => {
              close()
              say('Your request was sent.', 'success')
              void reload()
            }}
            path={path}
          />
        ) : open?.name === 'cancel' ? (
          <Sheet onClose={close} title="Cancel this request?">
            <Text tone="muted">
              Your request for {rupees(open.request.amountPaise)} is taken back. The money stays due to you, and you can ask for it again.
            </Text>
            <Button busy={busy} label="Cancel the request" onPress={() => cancel(open.request)} tone="danger" />
            <Button disabled={busy} label="Keep it" onPress={close} tone="soft" />
          </Sheet>
        ) : undefined
      }
      title="Withdraw"
    >
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Box>
            <NativeText style={styles.label}>To be paid to you</NativeText>
            <NativeText style={styles.due}>{rupees(data.duePaise)}</NativeText>
            <View style={styles.pair}>
              <Figure label="In a waiting request" value={rupees(data.openPaise)} />
              <Figure label="You can ask for" value={rupees(data.availablePaise)} />
            </View>
            {waiting ? (
              <Text tone="muted">
                Your request for {rupees(waiting.amountPaise)} is still waiting. You can ask again when it is paid or closed.
              </Text>
            ) : data.availablePaise > 0 ? (
              <Button icon={HandCoins} label="Request payout" onPress={() => setOpen({ name: 'ask' })} />
            ) : (
              <Text tone="muted">Nothing is due right now. Your share of an order is added when it is delivered.</Text>
            )}
            <Text size="caption" tone="muted">
              We pay you by bank transfer or UPI after a request is approved, and mark it as paid here. Counted from the delivered orders of {shop.name}.
            </Text>
          </Box>

          <Heading>Your requests</Heading>
          {data.requests.length === 0 ? (
            <Empty icon={Banknote}>No payout requests yet.</Empty>
          ) : (
            data.requests.map((request) => (
              <RequestCard key={request.id} onCancel={() => setOpen({ name: 'cancel', request })} request={request} />
            ))
          )}
        </>
      )}
    </Page>
  )
}

const Figure = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.figure}>
    <NativeText style={styles.label}>{label}</NativeText>
    <NativeText style={styles.amount}>{value}</NativeText>
  </View>
)

function RequestCard({ request, onCancel }: { request: WithdrawalDto; onCancel: () => void }) {
  const { account, paid } = request
  const [label, tone] = statuses[request.status]
  return (
    <Box>
      <Row>
        <Fill>
          <Strong>{rupees(request.amountPaise)}</Strong>
          <Text size="caption" tone="muted">Asked on {when(request.createdAt)}</Text>
        </Fill>
        <Tag label={label} tone={tone} />
      </Row>
      <Text size="caption" tone="muted">
        {account.kind === 'upi' ? `To UPI ${account.upiId}` : `To the bank account ${maskAccount(account.number)} of ${account.holder}`}
      </Text>
      {request.note ? <Text size="caption">{request.note}</Text> : null}
      {request.status === 'rejected' && request.rejectionReason ? <Text size="caption" tone="danger">Reason: {request.rejectionReason}</Text> : null}
      {paid ? (
        <Text size="caption" tone="muted">
          Paid on {when(paid.paidAt)} by {methods[paid.method]}{paid.reference ? ` · Reference: ${paid.reference}` : ''}
        </Text>
      ) : null}
      {paid?.isReversed ? (
        <Text size="caption" tone="danger">This payment was recorded by mistake and taken back. The money is due to you again.</Text>
      ) : null}
      {request.status === 'requested' && <Link danger label="Cancel request" onPress={onCancel} />}
    </Box>
  )
}

const kinds = [['bank', 'Bank account'], ['upi', 'UPI']] as const
type Field = 'amount' | 'holder' | 'number' | 'ifsc' | 'upiId' | 'note' | 'form'
type Errors = Partial<Record<Field, string>>
/** Where the server and the shared rules say a mistake is, and the field on this form that shows it. */
const fields: Record<string, Field> = {
  'account.holder': 'holder',
  'account.ifsc': 'ifsc',
  'account.number': 'number',
  'account.upiId': 'upiId',
  amountPaise: 'amount',
  note: 'note',
}

/** The form to ask for a payout. The amount starts at everything that can be asked for. */
function AskSheet({ path, availablePaise, onClose, onSent }: { path: string; availablePaise: number; onClose: () => void; onSent: () => void }) {
  const [amount, setAmount] = useState(() => inForm(availablePaise))
  const [kind, setKind] = useState<WithdrawalAccountKind>('bank')
  const [holder, setHolder] = useState('')
  const [number, setNumber] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [upiId, setUpiId] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, run] = useBusy()

  const send = () => {
    const amountPaise = amountToPaise(amount)
    const found: Errors = {}
    if (amountPaise === undefined || amountPaise <= 0) found.amount = 'Enter the amount in rupees, such as 2500 or 2500.50.'
    else if (amountPaise > availablePaise) found.amount = `You can ask for at most ${rupees(availablePaise)}.`
    const account = kind === 'bank' ? { holder, ifsc, kind, number } : { kind, upiId }
    // The amount has its own words above, so a stand-in keeps the shared rules to the other fields.
    const checked = withdrawalInputSchema.safeParse({ account, amountPaise: found.amount ? 1 : amountPaise, note })
    if (!checked.success) {
      for (const issue of checked.error.issues) found[fields[issue.path.join('.')] ?? 'form'] ??= issue.message
    }
    if (!checked.success || found.amount) return setErrors(found)
    setErrors({})
    void run(async () => {
      try {
        await api(path, withdrawalSchema, { body: checked.data, method: 'POST' })
        onSent()
      } catch (e) {
        const sent: Errors = {}
        for (const [name, message] of Object.entries(e instanceof ApiRequestError ? (e.fieldErrors ?? {}) : {})) {
          sent[fields[name] ?? 'form'] ??= message
        }
        setErrors(Object.keys(sent).length ? sent : { form: messageOf(e) })
      }
    })
  }

  return (
    <Sheet onClose={onClose} title="Request payout">
      <Input
        error={errors.amount}
        keyboardType="decimal-pad"
        label={`Amount in ₹ (up to ${rupees(availablePaise)})`}
        maxLength={11}
        onChangeText={setAmount}
        value={amount}
      />
      <NativeText style={styles.label}>Pay me by</NativeText>
      <Segment onChange={setKind} options={kinds} value={kind} />
      {kind === 'bank' ? (
        <>
          <Input autoCapitalize="words" error={errors.holder} label="Name on the account" maxLength={80} onChangeText={setHolder} value={holder} />
          <Input
            autoCorrect={false}
            error={errors.number}
            keyboardType="number-pad"
            label="Account number"
            maxLength={22}
            onChangeText={setNumber}
            value={number}
          />
          <Input
            autoCapitalize="characters"
            autoCorrect={false}
            error={errors.ifsc}
            label="IFSC"
            maxLength={11}
            onChangeText={(text) => setIfsc(text.toUpperCase())}
            placeholder="For example HDFC0001234"
            value={ifsc}
          />
        </>
      ) : (
        <Input
          autoCapitalize="none"
          autoCorrect={false}
          error={errors.upiId}
          keyboardType="email-address"
          label="UPI ID"
          maxLength={120}
          onChangeText={setUpiId}
          placeholder="For example name@bank"
          value={upiId}
        />
      )}
      <Input error={errors.note} label="Note (optional)" maxLength={300} onChangeText={setNote} value={note} />
      <Text size="caption" tone="muted">
        These details are used only to pay this request. Only you and our payments team can see them. Check them well: we pay to exactly what you type.
      </Text>
      {errors.form ? <Text tone="danger">{errors.form}</Text> : null}
      <Button busy={busy} label="Send request" onPress={send} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  label: { color: colors.textSecondary, fontSize: fs.secondary, fontWeight: '600' },
  due: { color: colors.primary, fontSize: 30, fontWeight: '700' },
  pair: { borderColor: colors.border, borderTopWidth: 1, flexDirection: 'row', gap: 12, paddingTop: 10 },
  figure: { flex: 1, gap: 2 },
  amount: { color: colors.text, fontSize: fs.amount, fontWeight: '700' },
})
