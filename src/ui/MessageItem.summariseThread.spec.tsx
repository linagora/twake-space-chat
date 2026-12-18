/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'

import { Article, Icon } from '@linagora/twake-icons'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Room } from '@/domain/room'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryAssistantPanel } from '@/test/fakes/InMemoryAssistantPanel'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r:x'
const ROW = 'message-summarise-thread'

const iconMarkup = (icon: typeof Article): HTMLElement =>
  render(<Icon icon={icon} size={16} />).container
const pathsOf = (el: Element): (string | null)[] =>
  [...el.querySelectorAll('svg path')].map(p => p.getAttribute('d'))

async function openAiMenu({
  room = {},
  hasAssistantPanel = true,
  hasThread = true
}: {
  room?: Partial<Room>
  hasAssistantPanel?: boolean
  hasThread?: boolean
} = {}): Promise<InMemoryAnalytics> {
  stubMediaBrowser()
  const analytics = new InMemoryAnalytics()
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={aMessage({
        id: '$t',
        text: 'Lunch?',
        thread: hasThread ? aThread({ threadId: '$t' }) : null
      })}
      isFirstOfGroup
      isLastOfGroup
      onOpenThread={jest.fn()}
      actions={{
        onReply: jest.fn(),
        onCopyLink: jest.fn(),
        onReact: jest.fn(),
        onRetry: jest.fn(),
        onDiscard: jest.fn(),
        isPinned: false,
        save: { isSaved: false, onToggle: jest.fn() },
        onAskAssistant: jest.fn()
      }}
    />,
    new InMemoryChatRepository({ rooms: [aRoom({ id: ROOM, ...room })] }),
    undefined,
    {},
    {
      analytics,
      ...(hasAssistantPanel
        ? { assistantPanel: new InMemoryAssistantPanel() }
        : {})
    }
  )
  hoverOn(await screen.findByRole('article'))
  await act(async () => {
    fireEvent.click(await screen.findByTestId('message-more'), { detail: 1 })
    await Promise.resolve()
  })
  await screen.findByRole('menu')
  fireEvent.click(await screen.findByTestId('message-ai'))
  await screen.findByTestId('message-ask-assistant')
  await act(async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
  })
  return analytics
}

beforeEach(() => {
  routerState.navigations.length = 0
  routerState.pathname = '/'
})

it('offers « Summarise the thread » on a message with a thread, and opens the assistant on it', async () => {
  const analytics = await openAiMenu()

  fireEvent.click(await screen.findByTestId(ROW))

  expect(routerState.navigations).toEqual([
    `/rooms/${encodeURIComponent(ROOM)}?assistant=${encodeURIComponent('$t')}`
  ])
  expect(analytics.events).toContainEqual({
    name: 'assistant_panel_toggled',
    roomId: ROOM,
    scope: 'thread',
    isOpen: true,
    input: 'pointer'
  })
})

it('draws « Summarise the thread » with the outline Article icon, not the filled Ai one', async () => {
  await openAiMenu()
  const row = await screen.findByTestId(ROW)

  expect(pathsOf(row)).toEqual(pathsOf(iconMarkup(Article)))
})

it('offers nothing on a message without a thread', async () => {
  await openAiMenu({ hasThread: false })

  expect(screen.queryByTestId(ROW)).toBeNull()
})

it('offers nothing in an encrypted room', async () => {
  await openAiMenu({ room: { isEncrypted: true } })

  expect(screen.queryByTestId(ROW)).toBeNull()
})

it('offers nothing without the stack of the workplace', async () => {
  await openAiMenu({ hasAssistantPanel: false })

  expect(screen.queryByTestId(ROW)).toBeNull()
})

it('offers nothing inside Twake Space, which has its own assistant', async () => {
  routerState.pathname = `/embed/rooms/${ROOM}`
  await openAiMenu()

  expect(screen.queryByTestId(ROW)).toBeNull()
})
