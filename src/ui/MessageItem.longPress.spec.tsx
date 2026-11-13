/** @jest-environment jsdom */
// A touch screen has no hover and iOS sends no contextmenu on a long press:
// a finger held on a message opens the menu of its « … » where the finger
// is, as a right click does (D171, D234; Emil skills audit, D634), as the
// rows of the room list already do (D478).
import { act, fireEvent, screen } from '@testing-library/react'

import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  // The labels are their keys, with their values: each reaction its own
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'
const TEXT = 'Held under the finger'

/** A pointer event of `pointerType` (jsdom has no PointerEvent). */
function pointer(
  target: Element,
  type: string,
  { x = 0, y = 0, pointerType = 'touch' } = {}
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y
  })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  fireEvent(target, event)
}

/** Holds the pointer on `target` for `ms`, then lifts it. */
function hold(
  target: Element,
  ms: number,
  point = { x: 120, y: 200 },
  pointerType = 'touch'
): void {
  pointer(target, 'pointerdown', { ...point, pointerType })
  act(() => {
    jest.advanceTimersByTime(ms)
  })
  pointer(target, 'pointerup', { ...point, pointerType })
}

const actionsMenu = (): HTMLElement | null =>
  screen.queryByRole('menu', { name: 'chat.actions' })

beforeEach(() => {
  stubMediaBrowser()
  jest.useFakeTimers()
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={aMessage({ id: '$m', text: TEXT })}
      isFirstOfGroup
      isLastOfGroup
      actions={{
        onReply: jest.fn(),
        onCopy: jest.fn(),
        onCopyLink: jest.fn(),
        onReact: jest.fn(),
        onRetry: jest.fn(),
        onDiscard: jest.fn(),
        isPinned: false,
        save: { isSaved: false, onToggle: jest.fn() }
      }}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [aMessage({ id: '$m', text: TEXT })] }
    })
  )
})
afterEach(() => {
  jest.useRealTimers()
})

it('a long press on a message opens its actions menu', () => {
  hold(screen.getByText(TEXT), 600)

  expect(actionsMenu()).not.toBeNull()
})

it('the menu of a long press opens where the finger is', () => {
  hold(screen.getByText(TEXT), 600, { x: 120, y: 200 })

  const paper = actionsMenu()?.closest('.MuiPopover-paper')
  expect(paper).toBeInstanceOf(HTMLElement)
  expect((paper as HTMLElement).style.top).toBe('200px')
  expect((paper as HTMLElement).style.left).toBe('120px')
})

it('a right click still opens the same menu under the pointer', () => {
  fireEvent.contextMenu(screen.getByText(TEXT), { clientX: 120, clientY: 200 })

  const paper = actionsMenu()?.closest('.MuiPopover-paper')
  expect((paper as HTMLElement | undefined)?.style.top).toBe('200px')
  expect((paper as HTMLElement | undefined)?.style.left).toBe('120px')
})

it('a short tap on a message opens no menu', () => {
  hold(screen.getByText(TEXT), 200)
  act(() => {
    jest.advanceTimersByTime(1000)
  })

  expect(actionsMenu()).toBeNull()
})

it('a finger that moves on the message (a scroll) opens no menu', () => {
  const text = screen.getByText(TEXT)
  pointer(text, 'pointerdown', { x: 120, y: 200 })
  pointer(text, 'pointermove', { x: 120, y: 240 })
  act(() => {
    jest.advanceTimersByTime(600)
  })

  expect(actionsMenu()).toBeNull()
})

it('a mouse held down on a message opens no menu: the mouse has the right click', () => {
  hold(screen.getByText(TEXT), 600, { x: 120, y: 200 }, 'mouse')

  expect(actionsMenu()).toBeNull()
})
