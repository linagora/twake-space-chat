import { clearDrafts, draftKey, readDraft, saveDraft } from './drafts'

/** The items are own properties, as in a browser `Storage`. */
class FakeStorage {
  [key: string]: unknown
  getItem(key: string): string | null {
    return Object.hasOwn(this, key) ? String(this[key]) : null
  }
  setItem(key: string, value: string): void {
    this[key] = value
  }
  removeItem(key: string): void {
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete this[key]
  }
}

describe('drafts', () => {
  const store = new FakeStorage()
  beforeAll(() => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: store,
      configurable: true
    })
  })

  it('keeps a draft per conversation, a thread apart from its room', () => {
    saveDraft(draftKey('!a'), 'Hello')
    saveDraft(draftKey('!a', '$t'), 'In the thread')

    expect(readDraft(draftKey('!a'))).toBe('Hello')
    expect(readDraft(draftKey('!a', '$t'))).toBe('In the thread')
    expect(readDraft(draftKey('!b'))).toBe('')
  })

  it('forgets a draft emptied, and every draft at sign-out', () => {
    saveDraft(draftKey('!a'), '   ')
    expect(readDraft(draftKey('!a'))).toBe('')

    saveDraft(draftKey('!c'), 'Later')
    clearDrafts(store)
    expect(readDraft(draftKey('!c'))).toBe('')
    expect(readDraft(draftKey('!a', '$t'))).toBe('')
  })
})
