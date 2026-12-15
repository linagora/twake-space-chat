/** @jest-environment jsdom */
// « Summarise the thread » in the « … » menu of a thread window: Twake
// Assistant beside the room, on the messages of that thread alone. The window
// asks the screen for the pane through the address of the room.
import { act, fireEvent, render, screen } from '@testing-library/react'

import { Article, Icon } from '@linagora/twake-icons'

import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import { InMemoryAssistantPanel } from '@/test/fakes/InMemoryAssistantPanel'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'
import { DESKTOP, asTouchScreen, restoreScreen } from '@/test/touchScreen'

import { ThreadPanel } from './ThreadPanel'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

const ROOM = '!r:x'

interface Callbacks {
  onToggleFolded: jest.Mock
  onLeaveExpanded: jest.Mock
  onClose: jest.Mock
}

async function openMenu(
  room: Partial<Room> = {},
  hasAssistantPanel = true,
  { isExpanded = false }: { isExpanded?: boolean } = {}
): Promise<Callbacks> {
  const callbacks: Callbacks = {
    onToggleFolded: jest.fn(),
    onLeaveExpanded: jest.fn(),
    onClose: jest.fn()
  }
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Design', ...room })],
    messages: { [ROOM]: [aMessage({ id: '$t', text: 'Lunch?' })] }
  })
  repository.seedThread('$t', [
    aMessage({ id: '$t', text: 'Lunch?' }),
    aMessage({ id: '$r', text: 'At noon' })
  ])
  await act(async () => {
    renderInChatApp(
      <ThreadPanel
        roomId={ROOM}
        threadId="$t"
        isFolded={false}
        isExpanded={isExpanded}
        onToggleExpanded={jest.fn()}
        onToggleFolded={callbacks.onToggleFolded}
        onLeaveExpanded={callbacks.onLeaveExpanded}
        onClose={callbacks.onClose}
        onOpenProfile={jest.fn()}
        onOpenRoom={jest.fn()}
      />,
      repository,
      undefined,
      {},
      hasAssistantPanel ? { assistantPanel: new InMemoryAssistantPanel() } : {}
    )
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve()
  })
  fireEvent.click(await screen.findByTestId('thread-menu'))
  return callbacks
}

// The subtitle comes from the room list, which the offer reads too: once it
// shows, the offer has had its answer
async function roomListHasArrived(): Promise<void> {
  expect((await screen.findByTestId('pane-subtitle')).textContent).toContain(
    'chat.threadInRoom {"room":"Design"}'
  )
}

const ASSISTANT_ADDRESS = `/rooms/${encodeURIComponent(ROOM)}?assistant=${encodeURIComponent('$t')}`

beforeEach(() => {
  // jsdom lays nothing out and has no matchMedia: a desktop, unless a test
  // asks for a phone
  globalThis.ResizeObserver = class {
    observe = (): void => undefined
    unobserve = (): void => undefined
    disconnect = (): void => undefined
  }
  asTouchScreen(DESKTOP)
  routerState.navigations.length = 0
  routerState.pathname = '/'
})

afterEach(restoreScreen)

const iconMarkup = (icon: typeof Article): HTMLElement =>
  render(<Icon icon={icon} size={16} />).container
const pathsOf = (el: Element): (string | null)[] =>
  [...el.querySelectorAll('svg path')].map(p => p.getAttribute('d'))

it('offers « Summarise the thread » in a clear room, and opens the assistant on that thread', async () => {
  await openMenu()

  const item = await screen.findByTestId('thread-summarise')
  expect(item.textContent).toBeTruthy()
  fireEvent.click(item)

  // The pane of the assistant of that thread, in the room of the thread
  expect(routerState.navigations).toHaveLength(1)
  expect(routerState.navigations[0]).toContain(encodeURIComponent(ROOM))
  expect(routerState.navigations[0]).toContain('assistant=')
  expect(routerState.navigations[0]).toContain(encodeURIComponent('$t'))
})

it('draws « Summarise the thread » with the outline Article icon, not the filled Ai one', async () => {
  await openMenu()
  const row = await screen.findByTestId('thread-summarise')

  expect(pathsOf(row)).toEqual(pathsOf(iconMarkup(Article)))
})

it('offers nothing in the thread of an encrypted room', async () => {
  await openMenu({ isEncrypted: true })

  expect(await screen.findByTestId('thread-follow')).not.toBeNull()
  await roomListHasArrived()
  expect(screen.queryByTestId('thread-summarise')).toBeNull()
})

it('offers nothing without the stack of the workplace', async () => {
  await openMenu({}, false)

  expect(await screen.findByTestId('thread-follow')).not.toBeNull()
  await roomListHasArrived()
  expect(screen.queryByTestId('thread-summarise')).toBeNull()
})

it('offers nothing inside Twake Space, which has its own assistant', async () => {
  routerState.pathname = `/embed/rooms/${ROOM}`
  await openMenu()

  expect(await screen.findByTestId('thread-follow')).not.toBeNull()
  await roomListHasArrived()
  expect(screen.queryByTestId('thread-summarise')).toBeNull()
})

// After the press the assistant is never covered by the thread window
describe('after « Summarise the thread », the window leaves the pane free', () => {
  async function press(callbacks: Promise<Callbacks>): Promise<Callbacks> {
    const done = await callbacks
    fireEvent.click(await screen.findByTestId('thread-summarise'))
    return done
  }

  it('folds a floating window and asks for the pane of that thread', async () => {
    const callbacks = await press(openMenu())

    expect(callbacks.onToggleFolded).toHaveBeenCalledTimes(1)
    expect(callbacks.onLeaveExpanded).not.toHaveBeenCalled()
    expect(callbacks.onClose).not.toHaveBeenCalled()
    expect(routerState.navigations).toEqual([ASSISTANT_ADDRESS])
  })

  it('gives the middle column back from an expanded thread', async () => {
    const callbacks = await press(openMenu({}, true, { isExpanded: true }))

    expect(callbacks.onLeaveExpanded).toHaveBeenCalledTimes(1)
    expect(callbacks.onToggleFolded).not.toHaveBeenCalled()
    expect(callbacks.onClose).not.toHaveBeenCalled()
    expect(routerState.navigations).toEqual([ASSISTANT_ADDRESS])
  })

  it('closes the window on a phone', async () => {
    asTouchScreen()
    const callbacks = await press(openMenu())

    expect(callbacks.onClose).toHaveBeenCalledTimes(1)
    expect(callbacks.onToggleFolded).not.toHaveBeenCalled()
    expect(callbacks.onLeaveExpanded).not.toHaveBeenCalled()
    expect(routerState.navigations).toEqual([ASSISTANT_ADDRESS])
  })
})
