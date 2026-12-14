import {
  appendToDraft,
  clearDrafts,
  draftKey,
  keepUnsentAsDraft,
  onRemoteDraft,
  readDraft,
  readDraftPicked,
  saveDraft,
  saveDraftPicked,
  setDraftAccount,
  stopDraftSync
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

  // The page reloads by itself when the browser closed the keys store
  // (2026-11-22): what failed to leave meanwhile is often more than one
  // message. D382: all of it comes back, never over what the user typed since.
  // « Insert » under an answer of the assistant
  describe('an answer of the assistant added to the draft', () => {
    it('goes under what was already typed, which stays', () => {
      saveDraft(draftKey('!ans'), 'Thanks for waiting')

      appendToDraft(draftKey('!ans'), '- Lunch at noon')

      const draft = readDraft(draftKey('!ans'))
      expect(draft.startsWith('Thanks for waiting')).toBe(true)
      expect(draft).toContain('- Lunch at noon')
      expect(draft.indexOf('Thanks')).toBeLessThan(draft.indexOf('Lunch'))
    })

    it('is the whole draft when nothing was typed', () => {
      appendToDraft(draftKey('!ansEmpty'), '- Lunch at noon')

      expect(readDraft(draftKey('!ansEmpty'))).toBe('- Lunch at noon')
    })

    it('goes under a draft of blank text as if there were none', () => {
      saveDraft(draftKey('!ansBlank'), '   ')

      appendToDraft(draftKey('!ansBlank'), 'Answer')

      expect(readDraft(draftKey('!ansBlank')).trim()).toBe('Answer')
    })

    it('adds a second answer under the first', () => {
      appendToDraft(draftKey('!ansTwice'), 'First answer')
      appendToDraft(draftKey('!ansTwice'), 'Second answer')

      const draft = readDraft(draftKey('!ansTwice'))
      expect(draft).toContain('First answer')
      expect(draft.indexOf('First')).toBeLessThan(draft.indexOf('Second'))
    })

    it('goes to the draft of the thread, not to the one of its room', () => {
      saveDraft(draftKey('!ansThread'), 'In the room')

      appendToDraft(draftKey('!ansThread', '$t'), 'In the thread')

      expect(readDraft(draftKey('!ansThread'))).toBe('In the room')
      expect(readDraft(draftKey('!ansThread', '$t'))).toBe('In the thread')
    })

    it('shows in the composer on screen, which is told as for a change of another tab', () => {
      const heard: string[] = []
      const stop = onRemoteDraft(key => heard.push(key))

      appendToDraft(draftKey('!ansShown'), 'Answer')
      stop()

      expect(heard).toEqual(['!ansShown'])
    })
  })

  describe('several messages left unsent in the open room', () => {
    const failed = (
      text: string
    ): { text: string; attachment: null; sendStatus: string } => ({
      text,
      attachment: null,
      sendStatus: 'failed'
    })
    const sent = { text: 'gone before', attachment: null, sendStatus: 'sent' }

    it('puts both texts back in the draft, in the order they were sent', () => {
      keepUnsentAsDraft('!two', [
        sent,
        failed('Can you call me?'),
        failed('It is about tomorrow')
      ])

      const draft = readDraft(draftKey('!two'))
      expect(draft).toContain('Can you call me?')
      expect(draft).toContain('It is about tomorrow')
      expect(draft.indexOf('Can you call me?')).toBeLessThan(
        draft.indexOf('It is about tomorrow')
      )
      expect(draft).not.toContain('gone before')
    })

    it('leaves the draft the user typed since as it is', () => {
      saveDraft(draftKey('!typed'), 'What I am writing now')

      keepUnsentAsDraft('!typed', [
        failed('Can you call me?'),
        failed('It is about tomorrow')
      ])

      expect(readDraft(draftKey('!typed'))).toBe('What I am writing now')
    })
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

describe('drafts in every open tab (#930)', () => {
  const next = (other: BroadcastChannel): Promise<unknown> =>
    new Promise(resolve => {
      other.onmessage = ({ data }: MessageEvent) => {
        resolve(data)
      }
    })
  const tick = (): Promise<void> =>
    new Promise(resolve => setTimeout(resolve, 20))
  let other: BroadcastChannel
  beforeEach(() => {
    other = new BroadcastChannel('twake-chat.drafts')
  })
  afterEach(() => {
    other.close()
  })
  afterAll(() => {
    stopDraftSync()
  })

  it('passes a change of this tab on to the others', async () => {
    const sent = next(other)
    saveDraft('!sync:t', 'Typed here')
    await expect(sent).resolves.toEqual({
      item: 'twake-chat.draft:@alice:example.org|!sync:t',
      value: 'Typed here'
    })
  })

  it('takes the change of another tab and tells the composer of it', async () => {
    const heard: string[] = []
    const stop = onRemoteDraft(key => heard.push(key))
    saveDraft('!sync:t', 'Old')
    other.postMessage({
      item: 'twake-chat.draft:@alice:example.org|!sync:t',
      value: 'Typed there'
    })
    await tick()
    expect(readDraft('!sync:t')).toBe('Typed there')
    other.postMessage({
      item: 'twake-chat.draft:@alice:example.org|!sync:t',
      value: null
    })
    await tick()
    stop()
    expect(readDraft('!sync:t')).toBe('')
    expect(heard).toEqual(['!sync:t', '!sync:t'])
  })

  it('answers a new tab with its drafts, to that tab alone', async () => {
    saveDraft('!kept:t', 'Kept')
    await tick()
    const items: unknown[] = []
    other.onmessage = ({ data }: MessageEvent) => items.push(data)
    other.postMessage({ ask: 'new-tab' })
    await tick()
    expect(items).toEqual([
      {
        to: 'new-tab',
        drafts: expect.objectContaining({
          'twake-chat.draft:@alice:example.org|!kept:t': 'Kept'
        }) as unknown
      }
    ])

    // The answer to another tab changes nothing here
    other.postMessage({
      to: 'new-tab',
      drafts: { 'twake-chat.draft:@alice:example.org|!kept:t': 'No' }
    })
    await tick()
    expect(readDraft('!kept:t')).toBe('Kept')
  })

  it('takes the answers to its question, and forgets what was sent meanwhile', async () => {
    stopDraftSync()
    sessionStorage.setItem('twake-chat.draft:@alice:example.org|!sent:t', 'Hel')
    sessionStorage.setItem('twake-chat.draft:@alice:example.org|!new:t', 'Mine')
    const asked = next(other)
    setDraftAccount('@alice:example.org')
    const { ask } = (await asked) as { ask: string }
    // Typed here before the answer came: kept
    saveDraft('!new:t', 'Mine, typed again')
    other.postMessage({
      to: ask,
      drafts: { 'twake-chat.draft:@alice:example.org|!there:t': 'Hi' }
    })
    await tick()
    expect(readDraft('!sent:t')).toBe('')
    expect(readDraft('!new:t')).toBe('Mine, typed again')
    expect(readDraft('!there:t')).toBe('Hi')
  })

  it('sends a clear in one message, which drops the mentions there too', async () => {
    saveDraft('!clear:t', 'hi Jean')
    saveDraftPicked('!clear:t', [{ id: '@jean:t', label: 'Jean' }])
    await tick()
    const items: unknown[] = []
    other.onmessage = ({ data }: MessageEvent) => items.push(data)
    saveDraft('!clear:t', '')
    await tick()
    expect(items).toEqual([
      { item: 'twake-chat.draft:@alice:example.org|!clear:t', value: null }
    ])

    sessionStorage.setItem('twake-chat.draft:@alice:example.org|!clear:t', 'a')
    sessionStorage.setItem(
      'twake-chat.draft:@alice:example.org|!clear:t#picked',
      '[]'
    )
    other.postMessage({
      item: 'twake-chat.draft:@alice:example.org|!clear:t',
      value: null
    })
    await tick()
    expect(readDraft('!clear:t')).toBe('')
    expect(
      sessionStorage.getItem(
        'twake-chat.draft:@alice:example.org|!clear:t#picked'
      )
    ).toBeNull()
  })

  describe('a change of another tab', () => {
    const item = (key: string): string =>
      `twake-chat.draft:@alice:example.org|${key}`
    let heard: string[]
    let stop: () => void
    beforeEach(() => {
      heard = []
      stop = onRemoteDraft(key => heard.push(key))
    })
    afterEach(() => {
      stop()
    })

    it('takes the mentions picked there, and tells the composer of that conversation', async () => {
      saveDraft('!m:t', 'hi Jean')
      other.postMessage({
        item: `${item('!m:t')}#picked`,
        value: JSON.stringify([{ id: '@jean:t', label: 'Jean' }])
      })
      await tick()
      expect(readDraftPicked('!m:t')).toEqual([
        { id: '@jean:t', label: 'Jean' }
      ])
      expect(heard).toEqual(['!m:t'])
    })

    it('drops the mentions unpicked there, and keeps the text', async () => {
      saveDraft('!u:t', 'hi Jean')
      saveDraftPicked('!u:t', [{ id: '@jean:t', label: 'Jean' }])
      other.postMessage({ item: `${item('!u:t')}#picked`, value: null })
      await tick()
      expect(readDraftPicked('!u:t')).toEqual([])
      expect(readDraft('!u:t')).toBe('hi Jean')
      expect(heard).toEqual(['!u:t'])
    })

    it('tells the composer once when several tabs send the same text', async () => {
      other.postMessage({ item: item('!same:t'), value: 'Same' })
      other.postMessage({ item: item('!same:t'), value: 'Same' })
      await tick()
      expect(readDraft('!same:t')).toBe('Same')
      expect(heard).toEqual(['!same:t'])
    })

    it('keeps the draft of another account of the tab without telling the account on screen', async () => {
      other.postMessage({
        item: 'twake-chat.draft:@bob:example.com|!b:t',
        value: 'From Bob, there'
      })
      await tick()
      expect(heard).toEqual([])
      expect(readDraft('!b:t')).toBe('')
      setDraftAccount('@bob:example.com')
      expect(readDraft('!b:t')).toBe('From Bob, there')
      setDraftAccount('@alice:example.org')
    })

    it('is lost, without a word to the composer, when the storage is full', async () => {
      saveDraft('!full:t', 'Mine')
      const full = jest
        .spyOn(sessionStorage, 'setItem')
        .mockImplementation(() => {
          throw new DOMException('full', 'QuotaExceededError')
        })
      other.postMessage({ item: item('!full:t'), value: 'Theirs' })
      await tick()
      full.mockRestore()
      expect(readDraft('!full:t')).toBe('Mine')
      expect(heard).toEqual([])
    })
  })

  it('ignores a message that is not about a draft', async () => {
    sessionStorage.setItem('twake-chat.session', 'kept')
    other.postMessage(null)
    other.postMessage({ item: 'twake-chat.session', value: null })
    other.postMessage({
      item: 'twake-chat.draft:@alice:example.org|!x',
      value: 3
    })
    await tick()
    expect(sessionStorage.getItem('twake-chat.session')).toBe('kept')
    expect(readDraft('!x')).toBe('')
  })
})
