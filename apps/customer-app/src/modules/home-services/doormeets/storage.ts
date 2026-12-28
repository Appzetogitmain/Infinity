import { storage as phone } from '../../../storage'

// The pages read their storage at once, as in a browser. It is kept in memory and saved to the phone in one entry.
const KEY = 'homeServices:pages'
let memory = new Map<string, string>()
let timer: ReturnType<typeof setTimeout> | undefined
const save = () => {
  clearTimeout(timer)
  timer = setTimeout(() => void phone.setItem(KEY, JSON.stringify([...memory])).catch(() => {}), 200)
}

export const storage = {
  async load() {
    const saved = await phone.getItem(KEY).catch(() => null)
    memory = new Map(saved ? (JSON.parse(saved) as [string, string][]) : [])
  },
  getItem: (key: string) => memory.get(key) ?? null,
  setItem(key: string, value: string) {
    memory.set(key, value)
    save()
  },
  removeItem(key: string) {
    memory.delete(key)
    save()
  },
  keys: () => [...memory.keys()],
}
