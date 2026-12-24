/** What may be typed in each field, and what is wrong with it. `clean` runs while typing or pasting. */
type Rule = { clean: (text: string) => string; error: (value: string) => string }

const upper = (text: string, max: number) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, max)

/** 12041995 becomes 12/04/1995 while typing. */
const cleanDate = (text: string) => {
  const d = text.replace(/\D/g, '').slice(0, 8)
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/')
}

/** DD/MM/YYYY as a local date, or undefined when no such day exists. */
export function parseDate(text: string) {
  const [, day, month, year] = (/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text) ?? []).map(Number)
  if (!day || !month || !year) return undefined
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day ? date : undefined
}

/** DD/MM/YYYY and YYYY-MM-DD, as the server stores it. */
export const toIsoDate = (text: string) => text.split('/').reverse().join('-')
export const fromIsoDate = (date: string | null) => date?.split('-').reverse().join('/') ?? ''

export const rules = {
  /** Works with typed, pasted and autofilled numbers, such as "+91 98765 43210". */
  phone: {
    clean: (text) =>
      text
        .replace(/\D/g, '')
        .replace(/^(?:91|0)(?=\d{10}$)/, '')
        .slice(0, 10),
    error: (value) => (/^[6-9]\d{9}$/.test(value) ? '' : 'Enter a valid 10-digit mobile number'),
  },
  name: {
    clean: (text) => text.replace(/[^\p{L}\p{M} .'-]/gu, '').slice(0, 60),
    error: (value) => (value.trim().length >= 3 ? '' : 'Enter your full name'),
  },
  licence: {
    clean: (text) => upper(text, 15),
    error: (value) => (/^[A-Z]{2}\d{13}$/.test(value) ? '' : 'Use this format: MP09 20160048123'),
  },
  /** State plates (MP09CZ4412) and Bharat plates (22BH1234AA). */
  plate: {
    clean: (text) => upper(text, 11),
    error: (value) =>
      /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/.test(value)
        ? ''
        : 'Use this format: MP09CZ4412',
  },
  model: {
    clean: (text) => text.slice(0, 40),
    error: (value) => (value.trim().length >= 2 ? '' : 'Enter the vehicle make and model'),
  },
  /** A document is valid through its expiry day. */
  expiry: {
    clean: cleanDate,
    error: (value) => {
      const date = parseDate(value)
      if (!date) return 'Enter the date as DD/MM/YYYY'
      return date >= new Date(new Date().setHours(0, 0, 0, 0)) ? '' : 'This document has expired'
    },
  },
} satisfies Record<string, Rule>
