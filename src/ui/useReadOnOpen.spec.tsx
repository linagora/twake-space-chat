/** @jest-environment jsdom */
import { renderHook, act } from '@testing-library/react'
import { type ReactNode } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { useReadOnOpen } from './useReadOnOpen'

/*
 * What an open room reads, and where its unread messages start (D558, D575):
 * the « New messages » separator over what was unread as it opened, kept once
 * it is read; nothing read before the count of the room is known.
 */

const ROOM = '!room:test'
const SETTLED_MS = 200

interface Opened {
  isLanding?: boolean
  rowUnread?: number
  mainUnread?: number
  isUnreadKnown?: boolean
  /** The ids of the messages of others; none: the room is not read yet. */
  ids?: string[] | null
  /** The messages shown are far back: newer ones lie below them. */
  isFarBack?: boolean
}

const viewOf = (ids: string[], hasNewerMessages = false): ChatView => ({
  info: {
    roomId: ROOM,
    name: 'General',
    avatarUrl: null,
    memberCount: 2,
    description: null,
    shareAlias: null,
    notificationLevel: 'all'
  },
  messages: ids.map(id => aMessage({ id, isOwn: false })),
  lines: [],
  hasOlderMessages: false,
  hasNewerMessages
})

/** The timeline, laid out: every message on screen, nothing over it. */
function aScroller(): { current: HTMLDivElement } {
  const element = document.createElement('div')
  Object.defineProperty(element, 'clientHeight', { value: 500 })
  document.body.append(element)
  return { current: element }
}

function lay(scroller: { current: HTMLDivElement }, ids: string[]): void {
  for (const id of ids) {
    if (document.getElementById(`message-${id}`)) continue
    const element = document.createElement('div')
    element.id = `message-${id}`
    scroller.current.append(element)
  }
}

const settle = (): void => {
  act(() => {
    jest.advanceTimersByTime(SETTLED_MS)
  })
}

type Props = Parameters<typeof useReadOnOpen>[0]

interface Open {
  result: { current: ReturnType<typeof useReadOnOpen> }
  markRoomAsRead: jest.SpyInstance
  readOnScreen: jest.SpyInstance
  reopen: (next: Opened) => void
}

function open(first: Opened): Open {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({ rooms: [] })),
    roomManagement: new InMemoryRoomManagement('@me:test'),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const markRoomAsRead = jest
    .spyOn(app.rooms, 'markRoomAsRead')
    .mockResolvedValue({ ok: true })
  const readOnScreen = jest
    .spyOn(app.rooms, 'readOnScreen')
    .mockResolvedValue({ ok: true })
  const scroller = aScroller()
  const propsOf = (opened: Opened): Props => {
    const ids = opened.ids === undefined ? ['a', 'b'] : opened.ids
    if (ids) lay(scroller, ids)
    return {
      roomId: ROOM,
      isLanding: opened.isLanding ?? false,
      rowUnread: opened.rowUnread ?? opened.mainUnread ?? 0,
      mainUnread: opened.mainUnread ?? 0,
      isUnreadKnown: opened.isUnreadKnown ?? true,
      view: ids ? viewOf(ids, opened.isFarBack) : undefined,
      scroller
    }
  }
  const hook = renderHook(useReadOnOpen, {
    initialProps: propsOf(first),
    wrapper: ({ children }: { children: ReactNode }) => (
      <ChatAppProvider
        value={{ app, accountKey: '@me:test', userId: '@me:test' }}
      >
        {children}
      </ChatAppProvider>
    )
  })
  settle()
  return {
    result: hook.result,
    markRoomAsRead,
    readOnScreen,
    reopen: (next: Opened) => {
      hook.rerender(propsOf(next))
      settle()
    }
  }
}

beforeEach(() => {
  document.body.innerHTML = ''
  jest.useFakeTimers()
  jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  jest.spyOn(document, 'hasFocus').mockReturnValue(true)
  document.elementFromPoint = () => null
  jest
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      return { top: 0, bottom: this.id ? 100 : 500 } as DOMRect
    })
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe('useReadOnOpen', () => {
  it('separates what was unread as the room opened, and keeps it once read', () => {
    const { result, reopen } = open({ mainUnread: 1 })
    expect(result.current).toEqual({ firstNewId: 'b', firstUnreadId: 'b' })
    reopen({ mainUnread: 0 })
    expect(result.current).toEqual({ firstNewId: 'b', firstUnreadId: 'b' })
  })

  it('opens at the first unread message from the count, before the count is known', () => {
    const { result } = open({
      ids: ['a', 'b', 'c'],
      mainUnread: 2,
      isUnreadKnown: false
    })
    expect(result.current).toEqual({ firstNewId: null, firstUnreadId: 'b' })
  })

  it('opens at the only unread message before the count is known', () => {
    const { result } = open({ mainUnread: 1, isUnreadKnown: false })
    expect(result.current).toEqual({ firstNewId: null, firstUnreadId: 'b' })
  })

  it('reads nothing before the count of the room is known', () => {
    const { readOnScreen, reopen } = open({
      isUnreadKnown: false,
      mainUnread: 1
    })
    expect(readOnScreen).not.toHaveBeenCalled()
    reopen({ mainUnread: 1 })
    expect(readOnScreen).toHaveBeenCalledTimes(1)
    expect(readOnScreen).toHaveBeenCalledWith(
      ROOM,
      expect.objectContaining({ shownId: 'b' })
    )
  })

  it('reads a new message once', () => {
    const { readOnScreen, reopen } = open({ mainUnread: 1 })
    reopen({ mainUnread: 1 })
    expect(readOnScreen).toHaveBeenCalledTimes(1)
    reopen({ ids: ['a', 'b', 'c'], mainUnread: 1 })
    expect(readOnScreen).toHaveBeenCalledTimes(2)
    expect(readOnScreen).toHaveBeenLastCalledWith(
      ROOM,
      expect.objectContaining({ shownId: 'c' })
    )
  })

  it('has no unread message to open at when nothing is unread', () => {
    const { result } = open({ mainUnread: 0 })
    expect(result.current).toEqual({ firstNewId: null, firstUnreadId: null })
  })

  it('waits for the room to be read', () => {
    const { result, readOnScreen } = open({ ids: null, mainUnread: 2 })
    expect(result.current).toEqual({ firstNewId: null, firstUnreadId: null })
    expect(readOnScreen).not.toHaveBeenCalled()
  })

  it('reads the card of a space whole, its threads counted too', () => {
    const { markRoomAsRead } = open({
      isLanding: true,
      rowUnread: 2,
      mainUnread: 0
    })
    expect(markRoomAsRead).toHaveBeenCalledWith(ROOM, 'pointer')
  })

  // After a jump to a message far back (a pin, a link): what is shown is
  // old, the unread messages lie below it (D575, Clément, 2026-11-06)
  it('reads nothing of messages far back, the newer ones not shown', () => {
    const { readOnScreen, markRoomAsRead } = open({
      mainUnread: 1,
      isFarBack: true
    })

    expect(readOnScreen).not.toHaveBeenCalled()
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })

  it('reads again once back at the latest messages', () => {
    const { readOnScreen, reopen } = open({ mainUnread: 1, isFarBack: true })

    reopen({ mainUnread: 1 })

    expect(readOnScreen).toHaveBeenCalledTimes(1)
    expect(readOnScreen).toHaveBeenCalledWith(
      ROOM,
      expect.objectContaining({ shownId: 'b' })
    )
  })

  it('never reads a conversation whole by opening it', () => {
    const { markRoomAsRead } = open({ rowUnread: 2, mainUnread: 2 })
    expect(markRoomAsRead).not.toHaveBeenCalled()
  })
})
