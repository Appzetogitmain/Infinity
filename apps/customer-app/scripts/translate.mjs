/**
 * npm run translate: collects the texts of the screens and translates the new ones into every
 * language of Google Translate. It runs on the PC only: the app gets the finished lists, so it
 * changes its language at once and without internet. Texts already in a list stay as they are, so a
 * translation can be corrected by hand. Add codes to do only those: npm run translate hi mr
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { languages, translate } from 'google-translate-api-x'
import ts from 'typescript'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const out = `${src}languages/`

// Before the login nobody has chosen a language. A machine must not reword legal texts.
const skippedFiles = ['LoginScreen.tsx', 'LoginHero.tsx', 'Splash.tsx']
const skippedCalls = ['require', 'themed', 'tone', 'Error', 'log']
const skippedNames = ['accent']
const brand = ['Infinity', 'OTP', 'B2B']
const indian = 'hi bn mr te ta gu ur kn or ml pa as mai sat ks sd ne gom doi mni-Mtei sa bho'.split(' ')

/** What to ask Google for instead, where a short text has more than one meaning. */
const clearer = {
  'About Infinity': 'Information about Infinity',
  'at Your Door': 'At your home',
  'Back': 'Go back',
  'Beauty': 'Beauty care',
  'Book': 'Make a booking',
  'Book Now': 'Make a booking now',
  'Book Ride': 'Reserve a taxi ride',
  'Bookings': 'My reservations',
  'Care': 'Health care',
  'Checked partners': 'Verified partners',
  'Change photo': 'Change the picture',
  'Choose': 'Choose a service',
  'Choose one.': 'Please select one.',
  'Clean': 'Cleaning',
  'Clear': 'Delete the text',
  'Clear prices': 'Transparent prices',
  'Close': 'Close this window',
  'Daily Needs': 'Daily essentials',
  'Dining': 'Restaurants',
  'Explore Now': 'See the services now',
  'Explore Services': 'See all services',
  'Female': 'Woman',
  'Finding where you are...': 'Finding your location...',
  'Fix It': 'Repair it',
  'Follow your booking and pay in one place.': 'See the status of your booking and pay in one place.',
  'Fresh': 'Fresh food',
  'Fulfillment': 'Order delivery',
  'Home Service': 'Services at home',
  'Home Services': 'Services at home',
  'Laundry': 'Laundry service',
  'Male': 'Man',
  'Medical': 'Medical services',
  'Meet your Infinity wallet': 'Your Infinity wallet is here',
  'Mobile': 'Mobile number',
  'Mobility': 'Taxi and rides',
  'More': 'See more',
  'Offers': 'Discount offers',
  'Open settings': 'Go to the settings',
  'Order Food': 'Order a meal',
  'Order Now': 'Order it now',
  'Profile photo': 'Profile picture',
  'Remove': 'Delete',
  'Save': 'Save the changes',
  'Set location': 'Choose a location',
  'Shop': 'Shopping',
  'Support in one place': 'Help in one place',
  'Theme': 'App color theme',
  'Track': 'Track the order',
  'Updates': 'News and updates',
  'Warehousing': 'Storage service',
  'Work': 'Office',
  'You are all caught up': 'There are no new notifications',
  'Your balance and payments will be in one place. Adding money opens soon.':
    'Your balance and payments will be in one place. You will be able to add money soon.',
  '{count} new': '{count} new notifications',
}

/** What JSX makes of a text over several lines. */
const joined = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean).join(' ')

function collect() {
  const texts = new Set()
  const add = (raw) => {
    const text = raw.trim()
    if (/[A-Za-z]{2}/.test(text) && /^[A-Z{]|\w \w/.test(text) && !brand.includes(text)) texts.add(text)
  }
  const files = readdirSync(src).filter((f) => f.endsWith('.tsx') && !skippedFiles.includes(f))
  for (const path of ['../App.tsx', ...files]) {
    const visit = (node) => {
      if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isTypeAliasDeclaration(node)) return
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const name = node.expression.name?.text ?? node.expression.text
        if (skippedCalls.includes(name)) return
      }
      if (ts.isPropertyAssignment(node) && skippedNames.includes(node.name.text)) return
      if (ts.isJsxText(node)) add(joined(node.text))
      else if (ts.isStringLiteralLike(node)) add(node.text)
      ts.forEachChild(node, visit)
    }
    visit(ts.createSourceFile(path, readFileSync(src + path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX))
  }
  return [...texts].sort()
}

const texts = collect()
if (process.argv.includes('--list')) {
  console.log(texts.join('\n'))
  process.exit()
}

const read = (code) => (existsSync(`${out}${code}.json`) ? JSON.parse(readFileSync(`${out}${code}.json`, 'utf8')) : [])
const write = (code, list) => writeFileSync(`${out}${code}.json`, `${JSON.stringify(list, null, 1)}\n`)

/** Google keeps {0}, but would translate {name} and the name of the app. */
const kept = /\{\w+\}|Infinity/g
function hide(text) {
  let i = 0
  return (clearer[text] ?? text).replace(kept, () => `{${i++}}`)
}
/** Buttons and labels have no full stop. Google adds one in some languages. */
function tidy(shown, text) {
  const plain = /[.?!:]$/.test(text) ? shown : shown.replace(/(?<=[^\s.])\s*[.。．۔।॥།။៕]$/u, '')
  // Without this mark a line in Arabic letters that starts with a Latin word runs the wrong way.
  return /[\u0590-\u08FF]/.test(plain) && /^[A-Za-z{]/.test(plain) ? `\u200F${plain}` : plain
}
function show(answer, text) {
  const parts = text.match(kept) ?? []
  // Some languages write the number in their own digits, which follow each other from 0 to 9.
  const digit = (own) => {
    let value = 0
    while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(own.codePointAt(0) - value - 1))) value++
    return value
  }
  const shown = answer.replace(/\{\s*(\p{Nd})\s*\}/gu, (all, own) => parts[digit(own)] ?? all)
  return parts.every((part) => shown.includes(part)) ? tidy(shown, text) : text
}

async function translated(list, to) {
  const done = []
  for (let from = 0; from < list.length; ) {
    let size = 0
    let end = from
    while (end < list.length && end - from < 60 && (size += list[end].length) < 2500) end++
    const part = list.slice(from, end)
    for (let attempt = 1; ; attempt++) {
      try {
        const answers = await translate(part.map(hide), { from: 'en', to, forceBatch: true, rejectOnPartialFail: true })
        done.push(...answers.map(({ text }, i) => show(text, part[i])))
        break
      } catch (error) {
        if (attempt === 4) throw error
        await new Promise((next) => setTimeout(next, 3000 * attempt))
      }
    }
    from = end
  }
  return done
}

const before = read('en')
// iw is an old code for he.
const names = Object.entries(languages).filter(([code]) => !['auto', 'en', 'iw'].includes(code))
const only = process.argv.slice(2)
const wanted = names.map(([code]) => code).filter((code) => only.length === 0 || only.includes(code))
const failed = []

async function work() {
  for (let code = wanted.shift(); code; code = wanted.shift()) {
    const missing = texts.filter((text) => !done[code].get(text))
    try {
      const fresh = await translated(missing, code)
      missing.forEach((text, i) => done[code].set(text, fresh[i]))
      process.stdout.write(`${code} `)
    } catch (error) {
      failed.push(`${code}: ${error.message}`)
    }
  }
}
const done = Object.fromEntries(
  names.map(([code]) => {
    const list = read(code)
    return [code, new Map(before.map((text, i) => [text, list[i]]))]
  })
)
await Promise.all([work(), work(), work(), work()])
// All lists have the order of en.json. A text that is still missing is null and shows in English.
write('en', texts)
for (const [code, list] of Object.entries(done)) {
  if (texts.some((text) => list.get(text))) write(code, texts.map((text) => list.get(text) ?? null))
}
if (failed.length > 0) console.log(`\nNot done, run it again:\n${failed.join('\n')}`)

/** The name of a language in that language. */
function ownName(code, english) {
  try {
    const own = new Intl.DisplayNames([code], { type: 'language', fallback: 'none' }).of(code)
    const same = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(code)
    if (!own || (own === same && code !== 'en')) return english
    return own[0].toLocaleUpperCase(code) + own.slice(1)
  } catch {
    return english
  }
}
const place = (code) => (code === 'en' ? -1 : indian.includes(code) ? indian.indexOf(code) : 99)
const sorted = [['en', 'English'], ...names.filter(([code]) => existsSync(`${out}${code}.json`))].sort(
  ([a, first], [b, second]) => place(a) - place(b) || first.localeCompare(second)
)
const quoted = (text) => (text.includes("'") ? `"${text}"` : `'${text}'`)
writeFileSync(
  `${out}index.ts`,
  `/* eslint-disable @typescript-eslint/no-require-imports -- loads a language only when it is chosen */
// Made by npm run translate.

/** Code, own name and English name. English and the languages of India come first. */
export const languages: [code: string, own: string, english: string][] = [
${sorted.map(([code, english]) => `  [${quoted(code)}, ${quoted(ownName(code, english))}, ${quoted(english)}],`).join('\n')}
]

/** The texts of a language, in the order of en.json. */
export const load: Record<string, () => (string | null)[]> = {
${sorted.filter(([code]) => code !== 'en').map(([code]) => `  ${/^\w+$/.test(code) ? code : quoted(code)}: () => require('./${code}.json') as (string | null)[],`).join('\n')}
}
`
)
console.log(`\n${texts.length} texts in ${sorted.length} languages`)
