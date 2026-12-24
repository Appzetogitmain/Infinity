import { useState } from 'react'
import { Platform, StyleSheet, Text as NativeText, View } from 'react-native'
import { categorySchema } from '@shared/contracts/grocery'
import type { CategoryDto } from '@shared/contracts/grocery'
import { BULK_ROWS, bulkResultSchema, linesOf, PASTE_FORMAT, PASTE_MORE, readPasted, toBulkRow } from '@shared/contracts/grocery/partner-extra'
import type { BulkPack, BulkRowResult, PastedProduct } from '@shared/contracts/grocery/partner-extra'
import { ApiRequestError } from '@shared/contracts/http'
import { z } from 'zod'
import { api } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Button, Card, Fill, Input, Link, Page, Row, Segment, Strong, Tag, Text } from '../../../ui'
import { messageOf, useBusy, useLoad } from '../../../useLoad'
import { plural, rupees } from '../model'
import type { ExtraScreenProps } from './shared'

const categoriesSchema = z.array(categorySchema)
const loadCategories = () => api('/grocery/partner/categories', categoriesSchema)

/** A product of the list with what the check, or the upload, said about it. */
type Judged = PastedProduct & { ok: boolean }
type Shown = 'all' | 'problems'
/** The most refused products the result names one by one. */
const NAMED = 30
/** The server takes requests of up to 100 kB. A longer list has to be sent in parts. */
const MAX_BYTES = 90_000
const TOO_LONG = 'This list is too long to send at once. Take some products out and add them after these.'

/** How many bytes a request with these products is. Letters outside English take more than one. */
const bytesOf = (products: PastedProduct[]) => encodeURIComponent(JSON.stringify(products.map(toBulkRow))).replace(/%[0-9A-F]{2}/g, 'x').length

/**
 * Lays the server's answers over the products they were sent for, in the order they were sent.
 * A product that has a problem already was not sent, and keeps it.
 */
function judge(products: PastedProduct[], answers: BulkRowResult[], fine: BulkRowResult['status']): Judged[] {
  let sent = 0
  return products.map((product) => {
    if (product.problem !== '') return { ...product, ok: false }
    const answer = answers[sent++]
    if (answer?.status === fine) return { ...product, ok: true }
    return { ...product, ok: false, problem: answer?.problem || 'The server did not accept this product. Check the list again.' }
  })
}

const packText = ({ label, pricePaise, mrpPaise, stock }: BulkPack) =>
  `${label} ${rupees(pricePaise)}${mrpPaise ? ` (MRP ${rupees(mrpPaise)})` : ''}${stock === null || stock === undefined ? '' : `, stock ${stock}`}`

/** The names a seller can write in the category column: every main category with the ones under it. */
function categoryLines(categories: CategoryDto[]) {
  return categories
    .filter(({ parentId }) => parentId === null)
    .map((main) => {
      const subs = categories.filter(({ parentId }) => parentId === main.id).map(({ name }) => name)
      return subs.length ? `${main.name}: ${subs.join(', ')}` : main.name
    })
}

/**
 * Many products at once from a pasted list. "Check" reads the list and asks the server about every product
 * without adding anything; "Add" then sends only the products that passed.
 */
export function BulkUploadScreen({ store, onBack }: ExtraScreenProps) {
  const path = `/grocery/partner/stores/${store.id}/products/bulk`
  const { data: categories } = useLoad(loadCategories)
  const [text, setText] = useState('')
  const [checked, setChecked] = useState<{ text: string; rows: Judged[] }>()
  const [done, setDone] = useState<{ created: number; left: Judged[] }>()
  const [error, setError] = useState('')
  const [shown, setShown] = useState<Shown>('all')
  const [showingNames, setShowingNames] = useState(false)
  const [checking, runCheck] = useBusy()
  const [adding, runAdd] = useBusy()

  // A check counts only for the text it read: after a change the list has to be checked again.
  const fresh = checked?.text === text ? checked : undefined
  const ready = fresh?.rows.filter(({ ok }) => ok) ?? []
  const problems = fresh?.rows.filter(({ ok }) => !ok) ?? []
  const [main, other] = (categories ?? []).filter(({ parentId }) => parentId === null)
  const example = [
    `Toor dal | ${main?.name ?? 'Staples'} | 500 g | 85 | 95 | 20`,
    '+ 1 kg | 160 | 180 | 12',
    `Butter | ${(other ?? main)?.name ?? 'Dairy'} | 100 g | 58.50`,
  ].join('\n')

  const check = () =>
    runCheck(async () => {
      setError('')
      setDone(undefined)
      const products = readPasted(text)
      if (products.length === 0) return setError('Write at least one product in the box.')
      const fine = products.filter(({ problem }) => problem === '')
      if (bytesOf(fine) > MAX_BYTES) return setError(TOO_LONG)
      try {
        const answers = fine.length
          ? (await api(path, bulkResultSchema, { body: { check: true, rows: fine.map(toBulkRow) }, method: 'POST' })).rows
          : []
        setChecked({ rows: judge(products, answers, 'valid'), text })
        setShown('all')
      } catch (e) {
        setError(messageOf(e))
      }
    })

  const add = () =>
    runAdd(async () => {
      if (!fresh || ready.length === 0) return
      setError('')
      try {
        const answer = await api(path, bulkResultSchema, { body: { rows: ready.map(toBulkRow) }, method: 'POST' })
        // Only the products that passed the check were sent. The others keep the problem the check found.
        const after = judge(fresh.rows, answer.rows, 'created')
        const left = after.filter(({ ok }) => !ok)
        const leftLines = new Set(left.map(({ line }) => line))
        setDone({ created: answer.created, left })
        // What was not added stays in the box, so that it can be corrected without pasting the list again.
        setText(linesOf(fresh.text, fresh.rows, ({ line }) => leftLines.has(line)))
        setChecked(undefined)
      } catch (e) {
        // A refusal of the whole request added nothing. After anything else nobody knows, and a new check will tell.
        const refused = e instanceof ApiRequestError && e.status >= 400 && e.status < 500
        setError(refused ? messageOf(e) : `${messageOf(e)} Some products may have been added. Check the list again before you add it.`)
        setChecked(undefined)
      }
    })

  return (
    <Page
      bar={
        <Row>
          <Fill>
            <Button busy={checking} disabled={text.trim() === '' || adding} label="Check" onPress={() => void check()} tone="soft" />
          </Fill>
          <Fill>
            <Button
              busy={adding}
              disabled={ready.length === 0 || checking}
              label={ready.length ? `Add ${plural(ready.length, 'product')}` : 'Add products'}
              onPress={() => void add()}
            />
          </Fill>
        </Row>
      }
      onBack={onBack}
      title="Add many products"
    >
      <Text tone="muted">Paste a list to add up to {BULK_ROWS} products to {store.name} at once. Nothing is added until you tap "Add".</Text>

      {done && (
        <View accessibilityLiveRegion="polite">
          <Box alert={done.created === 0}>
            <Strong>{done.created ? `${plural(done.created, 'product')} added` : 'No product was added'}</Strong>
            {done.created > 0 && (
              <Text tone="success">
                {store.isActive ? 'Customers can order them now.' : 'Customers will see them once your store is approved.'} You can add photos and change them under Products.
              </Text>
            )}
            {done.left.length > 0 && (
              <>
                <Text>
                  {plural(done.left.length, 'product')} {done.left.length === 1 ? 'was' : 'were'} not added and {done.left.length === 1 ? 'is' : 'are'} still in the box below. Correct {done.left.length === 1 ? 'it' : 'them'} and check again.
                </Text>
                {done.left.slice(0, NAMED).map((row) => (
                  <Text key={row.line} size="caption" tone="danger">{row.name || 'A line without a product'}: {row.problem}</Text>
                ))}
                {done.left.length > NAMED && <Text size="caption" tone="muted">And {done.left.length - NAMED} more.</Text>}
              </>
            )}
          </Box>
        </View>
      )}

      <Card title="How to write your list">
        <Text>One product on each line:</Text>
        <NativeText style={styles.code}>{PASTE_FORMAT}</NativeText>
        <Text>More pack sizes of the same product go on the lines under it, each starting with +</Text>
        <NativeText style={styles.code}>{PASTE_MORE}</NativeText>
        <Text>For example:</Text>
        <NativeText style={styles.code}>{example}</NativeText>
        <Text size="caption" tone="muted">
          Prices are in rupees, such as 120 or 120.50. The MRP and the stock can be left out. Rows copied from a spreadsheet work too. The category must be one of ours.
        </Text>
        {categories && <Link label={showingNames ? 'Hide the categories' : 'Show the categories you can use'} onPress={() => setShowingNames(!showingNames)} />}
        {categories && showingNames && (
          <>
            {categoryLines(categories).map((line) => (
              <Text key={line} size="caption">{line}</Text>
            ))}
            <Text size="caption" tone="muted">When two categories have the same name, write the main one in front, such as Dairy {'>'} Other.</Text>
          </>
        )}
      </Card>

      <Input
        autoCapitalize="none"
        autoCorrect={false}
        label="Your products"
        maxLength={60_000}
        multiline
        numberOfLines={8}
        onChangeText={setText}
        placeholder={PASTE_FORMAT}
        value={text}
      />
      {text !== '' && <Link danger disabled={checking || adding} label="Empty the box" onPress={() => { setText(''); setChecked(undefined); setError('') }} />}
      {error !== '' && <Text tone="danger">{error}</Text>}
      {checked && !fresh && !error && <Text tone="muted">You changed the list. Check it again.</Text>}

      {fresh && (
        <Card title="What we found">
          <View accessibilityLiveRegion="polite">
            <Text tone={ready.length ? 'success' : 'danger'}>
              {ready.length ? `${plural(ready.length, 'product')} can be added.` : 'No product can be added yet.'}
              {problems.length > 0 && ` ${plural(problems.length, 'product')} ${problems.length === 1 ? 'has' : 'have'} a problem and will be left out.`}
            </Text>
          </View>
          {problems.length > 0 && ready.length > 0 && (
            <Segment onChange={setShown} options={[['all', 'All', fresh.rows.length], ['problems', 'Problems', problems.length]]} value={shown} />
          )}
          <View style={styles.head}>
            <NativeText style={[styles.headText, styles.lineNo]}>Line</NativeText>
            <NativeText style={[styles.headText, styles.fill]}>Product</NativeText>
            <NativeText style={styles.headText}>Result</NativeText>
          </View>
          {(shown === 'problems' && ready.length > 0 ? problems : fresh.rows).map((row) => (
            <View key={row.line} style={styles.tr}>
              <NativeText style={[styles.cell, styles.lineNo]}>{row.line}</NativeText>
              <View style={styles.fill}>
                <NativeText style={styles.name}>{row.name || '–'}</NativeText>
                {row.packs.length > 0 && (
                  <NativeText style={styles.cell}>{[row.category, ...row.packs.map(packText)].filter(Boolean).join(' · ')}</NativeText>
                )}
                {!row.ok && <NativeText style={styles.problem}>{row.problem}</NativeText>}
              </View>
              <View style={styles.result}>
                <Tag label={row.ok ? 'Ready' : 'Problem'} tone={row.ok ? 'success' : 'danger'} />
              </View>
            </View>
          ))}
        </Card>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  code: {
    backgroundColor: colors.surfaceLight,
    borderRadius: 10,
    color: colors.deep,
    fontFamily: Platform.select({ default: 'monospace', ios: 'Menlo' }),
    fontSize: fs.secondary,
    padding: 10,
  },
  head: { borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 10, paddingBottom: 6 },
  headText: { color: colors.textSecondary, fontSize: fs.label, fontWeight: '700' },
  tr: { alignItems: 'flex-start', borderBottomColor: colors.surfaceLight, borderBottomWidth: 1, flexDirection: 'row', gap: 10, paddingBottom: 8 },
  lineNo: { width: 30 },
  cell: { color: colors.textSecondary, fontSize: fs.secondary },
  name: { color: colors.text, fontSize: fs.body, fontWeight: '600' },
  problem: { color: colors.danger, fontSize: fs.secondary, fontWeight: '600' },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  result: { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 },
})
