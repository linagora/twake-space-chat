import { QueryClient, QueryObserver } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import {
  chatKeys,
  chatViewQuery,
  FOLLOWS_SYNC,
  keepUnchangedMessages,
  pinsQuery,
  refreshAccount,
  refreshChanges,
  unreadThreadsQuery
} from './queries'

const message = (id: string, text = id): Message =>
  aMessage({ id, senderId: '@a:x', text })

const view = (messages: Message[], hasOlderMessages = true): ChatView => ({
  info: {
    roomId: '!r',
    name: 'Room',
    avatarUrl: null,
    memberCount: 2,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  },
  messages,
  lines: [],
  hasOlderMessages,
  hasNewerMessages: false
})

describe('keepUnchangedMessages', () => {
  it('keeps the identity of a message an older page shifted', () => {
    const before = view([message('b'), message('c')])
    const after = view([message('a'), message('b'), message('c')])

    const shared = keepUnchangedMessages(before, after) as ChatView

    expect(shared.messages.map(m => m.id)).toEqual(['a', 'b', 'c'])
    expect(shared.messages[1]).toBe(before.messages[0])
    expect(shared.messages[2]).toBe(before.messages[1])
  })

  it('gives a new identity to a message that changed, and keeps the view when nothing did', () => {
    const before = view([message('a'), message('b')])
    const edited = view([message('a'), message('b', 'b, corrected')])
    const same = view([message('a'), message('b')])

    const withEdit = keepUnchangedMessages(before, edited) as ChatView
    expect(withEdit.messages[0]).toBe(before.messages[0])
    expect(withEdit.messages[1]).not.toBe(before.messages[1])
    expect(withEdit.messages[1]?.text).toBe('b, corrected')
    expect(keepUnchangedMessages(before, same)).toBe(before)
  })

  it('takes the new view as is when there was none', () => {
    const after = view([message('a')])

    expect(keepUnchangedMessages(undefined, after)).toBe(after)
    expect(keepUnchangedMessages(after, null)).toBe(null)
  })
})

describe('refreshAccount', () => {
  it('leaves the queries of ToM and of the server alone, refetches the others', async () => {
    const queryClient = new QueryClient()
    const keys = [
      ['addressBook', 'a'],
      ['sentInvitations', 'a'],
      ['person', 'a', '@b:x'],
      ['spaceChildren', 'a', '!space:x'],
      chatKeys.rooms('a')
    ]
    for (const key of keys) queryClient.setQueryData(key, 1)

    await refreshAccount(queryClient, 'a')

    const stale = keys.filter(
      key => queryClient.getQueryState(key)?.isInvalidated
    )
    expect(stale).toEqual([chatKeys.rooms('a')])
  })
})

describe('the registry of keys and the sync', () => {
  // What the former denylist held: everything else was refreshed
  const NOT_FROM_SYNC = [
    'media',
    'mediaOrigin',
    'contacts',
    'addressBook',
    'sentInvitations',
    'person',
    'ownProfileEditable',
    'sharedSettings',
    'status',
    // From Twake Calendar, not the sync (D925)
    'busy',
    'myBot',
    // The bots of the owner, read on their screen (D944)
    'bots',
    // Asks Drive, not the sync: fresh 60 s, a save updates it in place (D904)
    'drive-saves',
    'spaceChildren',
    // The directory listing is not in the sync: Edit reads it, a save refreshes it (D516)
    'room-access',
    // Set by the poll of LiveUpdates; a preview does not change (D531)
    'presence',
    'link-preview',
    // The card of a message a link points at: a message the reader cannot
    // read is asked to the server each time, one GET per card on screen at
    // each sync otherwise; read once, as the preview of a web link (D531)
    'linked-message',
    // A room the user is not in: read once, maybe from another server
    'roomPreview',
    // Lives through subscribeDoNotDisturb: a refetch at each sync would
    // flicker between the PUT and its echo (D652)
    'doNotDisturb',
    // Read once per opening of « Schedule a meeting »: a refresh would reload
    // the form of Calendar and count it opened twice
    'meeting-attendees',
    // The options of a board for the menus of a task card: read when a menu
    // opens, kept five minutes
    'task-options',
    // Its read may send one uncached `/messages` per room of two with the
    // person: read when a room opens, never at each sync (D774)
    // The devices of the machine, no account: read when the pre-call opens
    'pre-call-devices',
    'conversation-of',
    // The server's list of delayed events (#1185): a refresh at each sync
    // would cost a GET each time. The list of a room is read again when a
    // message reaches it (the specs of ScheduledMessagesView and of the
    // composer), whether the server schedules does not change
    'canSchedule',
    'scheduled',
    // The sender of a shared mail and the service of the intent: read once
    // per opening of the screen, a sync does not change them
    'mail-sender',
    'intent-service',
    // The card of a task a message links to: read once when shown, Tasks is
    // not refetched at each sync
    'task',
    // The card of a Drive share: read from Drive, never by the Matrix sync
    'drive-share'
  ]
  const keys = Object.values(chatKeys).map(make =>
    (make as (...args: string[]) => readonly unknown[])(
      ...Array<string>(make.length).fill('x')
    )
  )
  const heads = [...new Set(keys.map(key => String(key[0])))]

  it('declares, for every head of a key, whether the sync refreshes it', () => {
    expect(Object.keys(FOLLOWS_SYNC).sort()).toEqual([...heads].sort())
  })

  it('refreshes exactly what it refreshed before the allowlist', async () => {
    const queryClient = new QueryClient()
    for (const key of keys) queryClient.setQueryData([...key], 1)
    await refreshAccount(queryClient, 'x')
    const refreshed = heads.filter(head =>
      queryClient
        .getQueryCache()
        .findAll({ queryKey: [head] })
        .every(query => query.state.isInvalidated)
    )
    expect(refreshed.sort()).toEqual(
      heads.filter(head => !NOT_FROM_SYNC.includes(head)).sort()
    )
  })
})

describe('the conversation links of a room (D774)', () => {
  it('are not read again at each sync, at a message of another room or at a key change', async () => {
    const queryClient = new QueryClient()
    const key = chatKeys.conversationOf('a', '!r:x')
    queryClient.setQueryData(key, null)

    await refreshChanges(queryClient, 'a', [
      { kind: 'sync' },
      { kind: 'timeline', roomId: '!other:x' },
      { kind: 'crypto' }
    ])

    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false)
  })
})

describe('the unread thread windows', () => {
  it('keeps no count from earlier: the query is dropped as soon as nobody reads it', () => {
    const options = unreadThreadsQuery({} as ChatApp, 'a')

    expect(options.gcTime).toBe(0)
  })

  const refreshedBy = async (
    change: Parameters<typeof refreshChanges>[2][number]
  ): Promise<boolean> => {
    const queryClient = new QueryClient()
    const key = chatKeys.unreadThreads('a')
    queryClient.setQueryData(key, [])
    await refreshChanges(queryClient, 'a', [change])
    return queryClient.getQueryState(key)?.isInvalidated === true
  }

  it('refresh with a timeline change or a receipt of any room', async () => {
    expect(await refreshedBy({ kind: 'timeline', roomId: '!other:x' })).toBe(
      true
    )
    expect(await refreshedBy({ kind: 'receipt', roomId: '!other:x' })).toBe(
      true
    )
  })

  it('stay as they are at the end of a response of the sync and at a typing', async () => {
    expect(await refreshedBy({ kind: 'sync' })).toBe(false)
    expect(await refreshedBy({ kind: 'typing', roomId: '!r:x' })).toBe(false)
  })
})

describe('a change that comes during the first read of a query', () => {
  const CHANGE = { kind: 'timeline', roomId: '!r' } as const

  /** A read of the app whose first answer is held, the next ones immediate. */
  function heldRead<T>(answer: T): {
    read: jest.Mock<Promise<T>, []>
    answerFirst: () => void
  } {
    let answerFirst = (): void => undefined
    const first = new Promise<T>(resolve => {
      answerFirst = () => {
        resolve(answer)
      }
    })
    const read = jest
      .fn<Promise<T>, []>()
      .mockReturnValueOnce(first)
      .mockResolvedValue(answer)
    return { read, answerFirst }
  }

  /** An app that reads only what the case says. */
  const appReading = (reads: Partial<ChatApp['messages']>): ChatApp => ({
    ...({} as ChatApp),
    messages: { ...({} as ChatApp['messages']), ...reads }
  })

  /** Every read on its way has answered, and nothing started one since. */
  const settled = async (queryClient: QueryClient): Promise<void> => {
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
      while (queryClient.isFetching() > 0)
        await new Promise(resolve => setTimeout(resolve, 0))
    }
  }

  /** The view of the room `!r` on screen, its first read on its way. */
  function showView(): {
    queryClient: QueryClient
    read: jest.Mock
    answerFirst: () => void
  } {
    const queryClient = new QueryClient()
    const { read, answerFirst } = heldRead<ChatView | null>(null)
    const app = appReading({ fetchChatView: read })
    new QueryObserver(queryClient, chatViewQuery(app, 'a', '!r')).subscribe(
      () => undefined
    )
    return { queryClient, read, answerFirst }
  }

  it('reads the view of the room once more when that read ends', async () => {
    const { queryClient, read, answerFirst } = showView()
    expect(read).toHaveBeenCalledTimes(1)

    void refreshChanges(queryClient, 'a', [CHANGE])
    await new Promise(resolve => setTimeout(resolve, 0))
    // Nothing new is asked while the first read is on its way
    expect(read).toHaveBeenCalledTimes(1)
    answerFirst()
    await settled(queryClient)

    expect(read).toHaveBeenCalledTimes(2)
  })

  it('reads it once more only, however many changes came meanwhile', async () => {
    const { queryClient, read, answerFirst } = showView()

    void refreshChanges(queryClient, 'a', [CHANGE])
    void refreshChanges(queryClient, 'a', [CHANGE, CHANGE])
    void refreshChanges(queryClient, 'a', [CHANGE])
    answerFirst()
    await settled(queryClient)

    expect(read).toHaveBeenCalledTimes(2)
  })

  it('reads the view as usual when no change came during its first read', async () => {
    const { queryClient, read, answerFirst } = showView()

    answerFirst()
    await settled(queryClient)

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('does not ask the server twice: the pins are not read again', async () => {
    const queryClient = new QueryClient()
    const { read, answerFirst } = heldRead<
      Awaited<ReturnType<ChatApp['messages']['fetchPins']>>
    >({ messages: [], canChange: false })
    const app = appReading({ fetchPins: read })
    new QueryObserver(queryClient, pinsQuery(app, 'a', '!r')).subscribe(
      () => undefined
    )

    void refreshChanges(queryClient, 'a', [CHANGE])
    void refreshChanges(queryClient, 'a', [CHANGE])
    answerFirst()
    await settled(queryClient)

    expect(read).toHaveBeenCalledTimes(1)
  })
})

// A cancelled read still runs in the shared worker, and may ask the server
describe('the reads in flight when the first sync is read', () => {
  const ROOM = '!r:x'
  const FIRST_SYNC = [
    { kind: 'sync' },
    { kind: 'timeline', roomId: ROOM }
  ] as const

  /** How many times each view on screen was read, the first read never over. */
  const readsAfterFirstSync = async (): Promise<Record<string, number>> => {
    const queryClient = new QueryClient()
    const views = {
      rooms: chatKeys.rooms('a'),
      pins: chatKeys.pins('a', ROOM),
      chatView: chatKeys.chatView('a', ROOM)
    }
    const reads = Object.entries(views).map(([name, queryKey]) => {
      const queryFn = jest.fn(() => new Promise<never>(() => undefined))
      const stop = new QueryObserver(queryClient, {
        queryKey,
        queryFn
      }).subscribe(() => undefined)
      return { name, queryFn, stop }
    })
    const tick = (): Promise<void> =>
      new Promise(resolve => setTimeout(resolve, 0))
    await tick()

    void refreshChanges(queryClient, 'a', FIRST_SYNC, true)
    await tick()

    const counts = Object.fromEntries(
      reads.map(({ name, queryFn }) => [name, queryFn.mock.calls.length])
    )
    reads.forEach(({ stop }) => {
      stop()
    })
    queryClient.clear()
    return counts
  }

  it('starts again the first read of the room list, begun before the sync', async () => {
    expect((await readsAfterFirstSync()).rooms).toBe(2)
  })

  it('never starts a second time the read of the pins or of the conversation of the open room', async () => {
    const { pins, chatView } = await readsAfterFirstSync()

    expect({ pins, chatView }).toEqual({ pins: 1, chatView: 1 })
  })
})

describe('the keys of the pre-call devices, the attachment stream and the chat views', () => {
  it('reads the devices of the machine under one key, no account', () => {
    expect(chatKeys.preCallDevices()).toEqual(['pre-call-devices'])
  })

  it('keys the stream of an attachment as the attachment, plus whether it is off', () => {
    expect(chatKeys.mediaAttachmentStream('a', '!r', '$m', true)).toEqual([
      ...chatKeys.mediaAttachment('a', '!r', '$m'),
      true
    ])
    expect(chatKeys.mediaAttachmentStream('a', '!r', '$m', false)).toEqual([
      ...chatKeys.mediaAttachment('a', '!r', '$m'),
      false
    ])
  })

  it('keys every chat view of an account by the account alone', () => {
    expect(chatKeys.chatViewAll('a')).toEqual(['chat-view', 'a'])
  })

  it('is a prefix of the key of any chat view of that account, and of no other', () => {
    const all = chatKeys.chatViewAll('a')
    const prefixOf = (key: readonly unknown[]): boolean =>
      all.every((part, index) => key[index] === part)

    expect(prefixOf(chatKeys.chatView('a', '!r'))).toBe(true)
    expect(prefixOf(chatKeys.chatView('a', '!r', '$anchor'))).toBe(true)
    expect(prefixOf(chatKeys.chatView('b', '!r'))).toBe(false)
  })
})
