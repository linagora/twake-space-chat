/** @jest-environment jsdom */
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryAssistantPanel } from '@/test/fakes/InMemoryAssistantPanel'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'

import { type ChatView } from './fetchChatView'
import {
  makeOpenAssistantPanel,
  type AssistantPanelRequest
} from './openAssistantPanel'

const ROOM = '!room:twake.app'
const LABELS = {
  summariseNew: 'Summarise the new messages',
  summarise: 'Summarise the conversation',
  actions: 'Decisions and tasks',
  summarisePeriod: 'Summarise the last 7 days',
  insert: 'Insert'
}
const request = (
  overrides: Partial<AssistantPanelRequest> = {}
): AssistantPanelRequest => ({
  roomId: ROOM,
  threadId: null,
  newSinceId: null,
  labels: LABELS,
  theme: 'light',
  ...overrides
})
const said = (id: string, text: string, who = 'Alice'): Message =>
  aMessage({ id, text, senderName: who })

interface Setup {
  panel: InMemoryAssistantPanel
  analytics: InMemoryAnalytics
  events: { onReady: jest.Mock; onInsert: jest.Mock }
  run: (
    overrides?: Partial<AssistantPanelRequest>,
    signal?: AbortSignal
  ) => Promise<void>
  saveOlderMessages: jest.Mock
  container: HTMLElement
  /** Lets the view of a room seeded `isViewPending` answer at last. */
  releaseView: () => void
}

function setup(
  seed: {
    room?: Partial<Room>
    messages?: readonly Message[]
    olderPages?: readonly (readonly Message[])[]
    threads?: Record<string, readonly Message[]>
    /** The view of the room does not answer until `releaseView`. */
    isViewPending?: boolean
    /** The room has no view: the read of it answers nothing. */
    isViewMissing?: boolean
  } = {}
): Setup {
  const repository = new InMemoryChatRepository({
    rooms: seed.room === undefined ? [] : [aRoom({ id: ROOM, ...seed.room })]
  })
  let messages = [...(seed.messages ?? [])]
  const older = [...(seed.olderPages ?? [])]
  const view = (): ChatView => ({
    info: {
      roomId: ROOM,
      name: 'General',
      avatarUrl: null,
      memberCount: 2,
      description: null,
      shareAlias: null,
      notificationLevel: 'all'
    },
    messages,
    lines: [],
    hasOlderMessages: older.length > 0,
    hasNewerMessages: false
  })
  const saveOlderMessages = jest.fn(() => {
    const page = older.pop()
    if (page) messages = [...page, ...messages]
    return Promise.resolve({ ok: true as const })
  })
  let releaseView = (): void => undefined
  const pending = new Promise<void>(resolve => {
    releaseView = resolve
  })
  const fetchChatView = jest.fn(() => {
    if (seed.isViewMissing) return Promise.resolve(null)
    return seed.isViewPending ? pending.then(view) : Promise.resolve(view())
  })
  const panel = new InMemoryAssistantPanel()
  const analytics = new InMemoryAnalytics()
  const open = makeOpenAssistantPanel({
    assistantPanel: panel,
    roomList: repository,
    timelines: { saveOlderMessages },
    fetchChatView,
    fetchThreadMessages: (_roomId, threadId) =>
      Promise.resolve(seed.threads?.[threadId] ?? null),
    analytics
  })
  const events = { onReady: jest.fn(), onInsert: jest.fn() }
  const container = document.createElement('div')
  const run = (
    overrides: Partial<AssistantPanelRequest> = {},
    signal = new AbortController().signal
  ): Promise<void> => open(container, request(overrides), events, signal)
  return {
    panel,
    analytics,
    events,
    run,
    saveOlderMessages,
    container,
    releaseView
  }
}

/** Lets what is pending run: the use case awaits several reads. */
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0))

describe('opening the assistant on a room', () => {
  it('gives it the messages of the room as text, with the words of the user', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [said('$1', 'Lunch at noon?'), said('$2', 'Fine', 'Bob')]
    })
    const open = run()
    await settle()

    const [shown] = panel.shown
    expect(shown?.context.content).toContain('Alice')
    expect(shown?.context.content).toContain('Lunch at noon?')
    expect(shown?.context.content).toContain('Bob')
    expect(shown?.context.content.indexOf('Lunch')).toBeLessThan(
      shown?.context.content.indexOf('Fine') ?? 0
    )
    expect(shown?.context.insertLabel).toBe('Insert')
    expect(shown?.context.theme).toBe('light')
    panel.closeByUser()
    await expect(open).resolves.toBeUndefined()
  })

  it('shows it in the container it is given', async () => {
    const { panel, container, run } = setup({
      room: {},
      messages: [said('$1', 'Hi')]
    })
    const open = run()
    await settle()

    expect(panel.shown[0]?.container).toBe(container)
    panel.closeByUser()
    await open
  })

  it('offers three requests when there are new messages: the new ones, the conversation, the decisions and tasks', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [
        said('$1', 'Old'),
        said('$2', 'New one'),
        said('$3', 'New two')
      ]
    })
    const open = run({ newSinceId: '$2' })
    await settle()

    const chips = panel.shown[0]?.context.suggestions ?? []
    expect(chips.map(chip => chip.message)).toEqual([
      LABELS.summariseNew,
      LABELS.summarise,
      LABELS.actions
    ])
    for (const chip of chips) expect(chip.instructions).not.toBe('')
    // The text tells where the new messages start
    const content = panel.shown[0]?.context.content ?? ''
    expect(content.indexOf('Old')).toBeLessThan(content.indexOf('New one'))
    panel.closeByUser()
    await open
  })

  it('does not offer to summarise the new messages when there are none', async () => {
    const { panel, run } = setup({ room: {}, messages: [said('$1', 'Old')] })
    const open = run({ newSinceId: null })
    await settle()

    expect(
      panel.shown[0]?.context.suggestions.map(chip => chip.message)
    ).toEqual([LABELS.summarise, LABELS.actions])
    panel.closeByUser()
    await open
  })

  it('offers no request in a room with nothing to read', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [aMessage({ id: '$1', text: '', notice: 'deleted' })]
    })
    const open = run()
    await settle()

    expect(panel.shown[0]?.context.suggestions).toEqual([])
    expect(panel.shown[0]?.context.content).toBe('')
    panel.closeByUser()
    await open
  })

  it('reads back older messages when the first page is short', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [said('$3', 'Recent')],
      olderPages: [[said('$1', 'Earlier one'), said('$2', 'Earlier two')]]
    })
    const open = run()
    await settle()

    const content = panel.shown[0]?.context.content ?? ''
    expect(content).toContain('Earlier one')
    expect(content).toContain('Recent')
    panel.closeByUser()
    await open
  })

  it('goes on with what it has read when an older page fails', async () => {
    const { panel, run, saveOlderMessages } = setup({
      room: {},
      messages: [said('$3', 'Recent')],
      olderPages: [[said('$1', 'Earlier')]]
    })
    saveOlderMessages.mockResolvedValue({ ok: false })
    const open = run()
    await settle()

    expect(panel.shown[0]?.context.content).toContain('Recent')
    panel.closeByUser()
    await open
  })

  const older = (count: number): Message[][] =>
    Array.from({ length: count }, (_, i) => [said(`$o${String(i)}`, 'older')])
  const crowdOf = (count: number): Message[] =>
    Array.from({ length: count }, (_, i) => said(`$c${String(i)}`, 'talk'))

  it('reads back at most 4 pages, however much older history there is', async () => {
    const { run, saveOlderMessages } = setup({
      room: {},
      messages: [said('$3', 'Recent')],
      olderPages: older(10)
    })
    void run()
    await settle()
    expect(saveOlderMessages).toHaveBeenCalledTimes(4)
  })

  it('reads back nothing once 100 messages are loaded', async () => {
    const { run, saveOlderMessages } = setup({
      room: {},
      messages: crowdOf(100),
      olderPages: older(1)
    })
    void run()
    await settle()
    expect(saveOlderMessages).not.toHaveBeenCalled()
  })

  it('reads back older messages while 99 are loaded', async () => {
    const { run, saveOlderMessages } = setup({
      room: {},
      messages: crowdOf(99),
      olderPages: older(1)
    })
    void run()
    await settle()
    expect(saveOlderMessages).toHaveBeenCalledTimes(1)
  })

  it('reads back nothing when the room has no older messages', async () => {
    const { panel, run, saveOlderMessages } = setup({
      room: {},
      messages: [said('$1', 'Only one')]
    })
    void run()
    await settle()
    expect(saveOlderMessages).not.toHaveBeenCalled()
    expect(panel.shown[0]?.context.content).toContain('Only one')
  })

  it('opens on nothing to read when the room cannot be read', async () => {
    const { panel, run } = setup({ room: {}, isViewMissing: true })
    void run()
    await settle()
    expect(panel.shown[0]?.context.content).toBe('')
    expect(panel.shown[0]?.context.suggestions).toEqual([])
  })

  it('keeps the newest messages when the text would be too long', async () => {
    const crowd = Array.from({ length: 600 }, (_, index) =>
      said(`$${String(index)}`, `message ${String(index)} ${'x'.repeat(500)}`)
    )
    const { panel, run } = setup({ room: {}, messages: crowd })
    const open = run()
    await settle()

    const content = panel.shown[0]?.context.content ?? ''
    expect(content.length).toBeLessThanOrEqual(40_000)
    expect(content).toContain('message 599 ')
    expect(content).not.toContain('message 0 ')
    panel.closeByUser()
    await open
  })
})

describe('opening the assistant on a thread', () => {
  it('gives it the messages of that thread alone', async () => {
    const { panel, analytics, run } = setup({
      room: {},
      messages: [said('$1', 'Main talk')],
      threads: { $root: [said('$root', 'Plan the trip'), said('$r', 'Train?')] }
    })
    const open = run({ threadId: '$root' })
    await settle()

    const content = panel.shown[0]?.context.content ?? ''
    expect(content).toContain('Plan the trip')
    expect(content).toContain('Train?')
    expect(content).not.toContain('Main talk')
    panel.ready()
    expect(analytics.events).toContainEqual({
      name: 'assistant_panel_ready',
      roomId: ROOM,
      scope: 'thread'
    })
    panel.closeByUser()
    await open
  })
})

describe('opening the assistant on a thread nobody can read', () => {
  it('opens on nothing to read, without failing', async () => {
    const { panel, run } = setup({ room: {} })
    void run({ threadId: '$gone' })
    await settle()
    expect(panel.shown[0]?.context.content).toBe('')
    expect(panel.shown[0]?.context.suggestions).toEqual([])
  })
})

describe('the rooms that never offer it', () => {
  it.each([
    ['an encrypted room', { isEncrypted: true }],
    ['a space', { isSpace: true }]
  ])('sends nothing for %s', async (_name, room) => {
    const { panel, analytics, run } = setup({
      room,
      messages: [said('$1', 'Secret plans')]
    })

    await expect(run()).rejects.toThrow('assistant_not_offered')

    expect(panel.shown).toEqual([])
    expect(analytics.events).toContainEqual({
      name: 'assistant_panel_failed',
      roomId: ROOM,
      errorCode: 'assistant_not_offered'
    })
  })

  it('sends nothing for the thread of an encrypted room either', async () => {
    const { panel, run } = setup({
      room: { isEncrypted: true },
      threads: { $root: [said('$root', 'Secret plans')] }
    })

    await expect(run({ threadId: '$root' })).rejects.toThrow(
      'assistant_not_offered'
    )
    expect(panel.shown).toEqual([])
  })

  it('sends nothing for a room the user is not in', async () => {
    const { panel, run } = setup({})

    await expect(run()).rejects.toThrow('assistant_not_offered')
    expect(panel.shown).toEqual([])
  })
})

describe('what the assistant says back', () => {
  it('hands « Insert » to the screen and counts it without the text', async () => {
    const { panel, events, analytics, run } = setup({
      room: {},
      messages: [said('$1', 'Lunch at noon?')]
    })
    const open = run()
    await settle()

    panel.ready()
    panel.insert('Summary: lunch at noon')

    expect(events.onReady).toHaveBeenCalledTimes(1)
    expect(events.onInsert).toHaveBeenCalledWith('Summary: lunch at noon')
    expect(analytics.events).toContainEqual({
      name: 'assistant_answer_inserted',
      roomId: ROOM,
      input: 'pointer'
    })
    expect(analytics.events).toContainEqual({
      name: 'assistant_panel_ready',
      roomId: ROOM,
      scope: 'room'
    })
    panel.closeByUser()
    await open
  })

  it('tells analytics nothing of the messages nor of the workplace', async () => {
    const { panel, analytics, run } = setup({
      room: {},
      messages: [said('$1', 'The budget is 4200 euros')]
    })
    const open = run()
    await settle()
    panel.ready()
    panel.insert('Budget: 4200 euros')
    panel.fail('https://alice.twake.app answered 500')
    await expect(open).rejects.toThrow()

    const tracked = JSON.stringify(analytics.events)
    expect(tracked).not.toContain('4200')
    // The room id holds the server; the address of the workplace is not sent
    expect(tracked).not.toContain('alice.twake.app')
    expect(tracked).not.toContain('https')
    expect(tracked).not.toContain('500')
    expect(tracked).not.toContain('Alice')
  })

  it('fails with the reason when the assistant cannot show, and counts it', async () => {
    const { panel, analytics, run } = setup({
      room: {},
      messages: [said('$1', 'Hi')]
    })
    const open = run()
    await settle()

    panel.fail('not_ready')

    await expect(open).rejects.toThrow('not_ready')
    expect(analytics.events).toContainEqual({
      name: 'assistant_panel_failed',
      roomId: ROOM,
      errorCode: 'not_ready'
    })
  })
})

describe('closing the assistant while it loads', () => {
  it('sends nothing when closed while the messages are read', async () => {
    const { panel, analytics, run, releaseView } = setup({
      room: {},
      isViewPending: true
    })
    const closing = new AbortController()
    const open = run({}, closing.signal)
    await settle()

    closing.abort()
    // The messages come back after the close
    releaseView()

    await expect(open).resolves.toBeUndefined()
    expect(panel.shown).toEqual([])
    expect(analytics.events).toEqual([])
  })

  it('sends nothing when closed before the messages come back', async () => {
    const { panel, run } = setup({ room: {}, messages: [said('$1', 'Hi')] })
    const closing = new AbortController()
    const open = run({}, closing.signal)
    closing.abort()

    await expect(open).resolves.toBeUndefined()
    expect(panel.shown).toEqual([])
  })

  it('shows no failure when the assistant fails because it was closed', async () => {
    const { panel, analytics, run } = setup({
      room: {},
      messages: [said('$1', 'Hi')]
    })
    const closing = new AbortController()
    const open = run({}, closing.signal)
    await settle()

    closing.abort()
    panel.fail('not_ready')

    await expect(open).resolves.toBeUndefined()
    expect(analytics.events).toEqual([])
  })
})

describe('opening the assistant on a period', () => {
  const FROM = 1_000
  const TO = 2_000
  const at = (id: string, sentAt: number, text = id): Message =>
    aMessage({ id, text, sentAt, senderName: 'Alice' })

  it('holds only the messages within the bounds, both ends included', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [
        at('$before', FROM - 1, 'too early'),
        at('$start', FROM, 'at start'),
        at('$mid', 1_500, 'in between'),
        at('$end', TO, 'at end'),
        at('$after', TO + 1, 'too late')
      ]
    })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()

    const content = panel.shown[0]?.context.content ?? ''
    expect(content).toContain('at start')
    expect(content).toContain('in between')
    expect(content).toContain('at end')
    expect(content).not.toContain('too early')
    expect(content).not.toContain('too late')
  })

  it('reads older pages back until a message older than the start is loaded', async () => {
    const { panel, run, saveOlderMessages } = setup({
      room: {},
      messages: [at('$new', 1_800, 'recent')],
      // popped from the end: the nearest page last
      olderPages: [
        [at('$ancient', 10, 'ancient')],
        [at('$old', FROM - 5, 'was old'), at('$inside', 1_200, 'inside')],
        [at('$just', 1_400, 'just before')]
      ]
    })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()

    // Two pages reach a message older than the start; the third is not read
    expect(saveOlderMessages).toHaveBeenCalledTimes(2)
    const content = panel.shown[0]?.context.content ?? ''
    expect(content).toContain('inside')
    expect(content).toContain('just before')
    expect(content).not.toContain('was old')
  })

  it('does not page back while the period is already covered, even with few messages', async () => {
    const { run, saveOlderMessages } = setup({
      room: {},
      messages: [at('$a', 500), at('$b', 1_500)],
      olderPages: [[at('$c', 100)]]
    })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()
    expect(saveOlderMessages).not.toHaveBeenCalled()
  })

  it('does not stop at 100 messages: it pages on while the period is not reached', async () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      at(`$m${String(i)}`, 1_500 + i)
    )
    const { run, saveOlderMessages } = setup({
      room: {},
      messages: many,
      olderPages: [[at('$older', 10)]]
    })
    void run({ period: { fromTs: 0, toTs: TO } })
    await settle()
    expect(saveOlderMessages).toHaveBeenCalledTimes(1)
  })

  it('stops when there is nothing older', async () => {
    const { panel, run, saveOlderMessages } = setup({
      room: {},
      messages: [at('$only', 1_500, 'only one')]
    })
    void run({ period: { fromTs: 0, toTs: TO } })
    await settle()
    expect(saveOlderMessages).not.toHaveBeenCalled()
    expect(panel.shown[0]?.context.content).toContain('only one')
  })

  it('reads at most 20 pages back for a period older than the history it can reach', async () => {
    const pages = Array.from({ length: 30 }, (_, i) => [
      at(`$p${String(i)}`, 1_900 - i)
    ])
    const { run, saveOlderMessages } = setup({
      room: {},
      messages: [at('$live', 1_950)],
      olderPages: pages
    })
    void run({ period: { fromTs: 0, toTs: TO } })
    await settle()
    expect(saveOlderMessages).toHaveBeenCalledTimes(20)
  })

  it('gives the period chip first, with its label, then the decisions chip', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [at('$a', 1_500, 'hello')]
    })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()

    const chips = panel.shown[0]?.context.suggestions ?? []
    expect(chips.map(chip => chip.name)).toEqual(['period', 'actions'])
    expect(chips[0]?.message).toBe('Summarise the last 7 days')
    expect(chips[0]?.instructions).toEqual(expect.any(String))
  })

  it('a period with no message offers no chip, as an empty room does', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [at('$a', 5_000, 'later')]
    })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()
    expect(panel.shown[0]?.context.suggestions).toEqual([])
  })

  it('without a period it is unchanged: the new, conversation and decisions chips', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [said('$1', 'a'), said('$2', 'b')]
    })
    void run({ newSinceId: '$2' })
    await settle()
    expect(panel.shown[0]?.context.suggestions.map(chip => chip.name)).toEqual([
      'new',
      'all',
      'actions'
    ])
  })

  it('a message exactly at the start is in the period and does not end the reading back', async () => {
    const { panel, run, saveOlderMessages } = setup({
      room: {},
      messages: [at('$start', FROM, 'at start')],
      olderPages: [[at('$old', FROM - 1, 'was old')]]
    })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()
    expect(saveOlderMessages).toHaveBeenCalledTimes(1)
    const content = panel.shown[0]?.context.content ?? ''
    expect(content).toContain('at start')
    expect(content).not.toContain('was old')
  })

  it('opens on nothing to read when the room cannot be read', async () => {
    const { panel, run } = setup({ room: {}, isViewMissing: true })
    void run({ period: { fromTs: FROM, toTs: TO } })
    await settle()
    expect(panel.shown[0]?.context.content).toBe('')
    expect(panel.shown[0]?.context.suggestions).toEqual([])
  })

  it('falls back to the label of the conversation when the period has no label', async () => {
    const { panel, run } = setup({
      room: {},
      messages: [at('$a', 1_500, 'hello')]
    })
    const { summarisePeriod: _unused, ...labels } = LABELS
    void run({ period: { fromTs: FROM, toTs: TO }, labels })
    await settle()
    expect(panel.shown[0]?.context.suggestions[0]?.message).toBe(
      LABELS.summarise
    )
  })
})
