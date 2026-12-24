import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

const folder = new URL('./languages/', import.meta.url)
const read = (file) => readFileSync(new URL(file, folder), 'utf8')
const lists = readdirSync(folder).filter((file) => file.endsWith('.json'))
const english = JSON.parse(read('en.json'))
const parts = (text) => (text.match(/\{\w+\}|Infinity/g) ?? []).sort().join()

test('every language has all texts, with their changing parts and the name of the app', () => {
  for (const file of lists) {
    const list = JSON.parse(read(file))
    assert.equal(list.length, english.length, file)
    list.forEach((text, i) => {
      if (text === null) return // shows in English
      assert.ok(text.trim(), `${file}: ${english[i]} is empty`)
      assert.equal(parts(text), parts(english[i]), `${file}: ${text}`)
    })
  }
})

test('every list can be chosen', () => {
  const index = read('index.ts')
  for (const file of lists) assert.ok(index.includes(`['${file.replace('.json', '')}', `), file)
})
