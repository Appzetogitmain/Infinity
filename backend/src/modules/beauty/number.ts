import { randomInt } from 'node:crypto'

/** Easy to read out: no 0, O, 1 or I. */
const letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const newNumber = (first: 'B' | 'S') => first + Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join('')
