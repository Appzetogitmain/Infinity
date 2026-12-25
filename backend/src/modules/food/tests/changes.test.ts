import { describe, expect, it } from 'vitest'
import { changed, nextVersion } from '../changes'

describe('changes of the categories', () => {
  it('answers at once when the app has not seen the newest version', async () => {
    const now = await nextVersion(0)
    expect(await nextVersion(now - 1)).toBe(now)
    // What an app without a version, or somebody else, may send.
    expect(await nextVersion(Number(undefined))).toBe(now)
  })
  it('keeps every app waiting until something changes', async () => {
    const seen = await nextVersion(0)
    let answers = 0
    const apps = [1, 2, 3].map(() => nextVersion(seen).then((version) => (answers++, version)))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(answers).toBe(0)
    changed()
    expect(await Promise.all(apps)).toEqual([seen + 1, seen + 1, seen + 1])
  })
  it('does not miss a change made between two questions', async () => {
    const seen = await nextVersion(0)
    changed()
    expect(await nextVersion(seen)).toBe(seen + 1)
  })
  it('answers with the same version when nothing changes', async () => {
    const seen = await nextVersion(0)
    expect(await nextVersion(seen, 20)).toBe(seen)
  })
})
