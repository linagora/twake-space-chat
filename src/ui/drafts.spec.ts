import {
  clearDrafts,
  draftKey,
  keepUnsentAsDraft,
  readDraft,
  readDraftPicked,
  saveDraft,
  saveDraftPicked,
  setDraftAccount
} from './drafts'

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

  beforeEach(() => {
    setDraftAccount('@alice:example.org')
  })

  it('keeps a draft per conversation, a thread apart from its room', () => {
    saveDraft(draftKey('!a'), 'Hello')
    saveDraft(draftKey('!a', '$t'), 'In the thread')

    expect(readDraft(draftKey('!a'))).toBe('Hello')
    expect(readDraft(draftKey('!a', '$t'))).toBe('In the thread')
    expect(readDraft(draftKey('!b'))).toBe('')
  })

  it('keeps a draft per account in a room two accounts share', () => {
    saveDraft(draftKey('!shared'), 'From Alice')
    setDraftAccount('@bob:example.com')
    saveDraft(draftKey('!shared'), 'From Bob')

    expect(readDraft(draftKey('!shared'))).toBe('From Bob')
    setDraftAccount('@alice:example.org')
    expect(readDraft(draftKey('!shared'))).toBe('From Alice')
  })

  it('forgets a draft emptied, and the drafts of an account at its sign-out', () => {
    saveDraft(draftKey('!a'), '   ')
    expect(readDraft(draftKey('!a'))).toBe('')

    saveDraft(draftKey('!c'), 'Later')
    clearDrafts(store, '@alice:example.org')
    expect(readDraft(draftKey('!c'))).toBe('')
    expect(readDraft(draftKey('!a', '$t'))).toBe('')
    setDraftAccount('@bob:example.com')
    expect(readDraft(draftKey('!shared'))).toBe('From Bob')
  })

  it('puts the text of unsent messages back as a draft, never over one', () => {
    const failed = { text: 'left', attachment: null, sendStatus: 'failed' }
    const sent = { text: 'ok', attachment: null, sendStatus: 'sent' }
    keepUnsentAsDraft('!u', [sent, failed])
    expect(readDraft(draftKey('!u'))).toBe('left')
    keepUnsentAsDraft('!u', [{ ...failed, text: 'other' }])
    expect(readDraft(draftKey('!u'))).toBe('left')
  })
})

describe('draft mentions', () => {
  it('keeps what was picked with the draft, until the draft is forgotten', () => {
    saveDraft('!r:t', 'hi Jean')
    saveDraftPicked('!r:t', [{ id: '@jean:t', label: 'Jean' }])

    expect(readDraftPicked('!r:t')).toEqual([
      { id: '@jean:t', label: 'Jean', insert: undefined }
    ])
    saveDraft('!r:t', '')
    expect(readDraftPicked('!r:t')).toEqual([])
  })
})
