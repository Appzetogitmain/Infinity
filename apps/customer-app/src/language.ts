import { load } from './languages'
import english from './languages/en.json'

/** The current language. Change it with applyLanguage. */
export let language = 'en'
let words = new Map<string, string>()

/** Changes all texts. Shows with the next render of App, so call it before setting state. */
export function applyLanguage(code = 'en') {
  const next = code in load ? code : 'en' // an update can drop a saved language
  if (next === language) return
  language = next
  const list = load[next]?.()
  words = new Map(list?.map((text, i) => [english[i]!, text ?? english[i]!]))
}

/**
 * A text in the current language. What is not in en.json, such as a name, stays as it is.
 * Text and Label do this by themselves. Texts with a changing part need it: t('Hi {name}', { name })
 */
export function t(text: string, parts?: Record<string, string | number>) {
  const key = text.trim()
  const found = words.get(key)
  const shown = found === undefined ? text : text.replace(key, () => found)
  return parts ? shown.replace(/\{(\w+)\}/g, (_, name: string) => String(parts[name])) : shown
}
