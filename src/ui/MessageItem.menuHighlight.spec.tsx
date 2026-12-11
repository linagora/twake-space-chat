/** @jest-environment jsdom */
// While the contextual menu of a message is open (long press on a phone, or
// right click), the message shows a subtle highlight, so the user sees which
// message the menu is about (designer feedback, 2026-12-11). Hook: the
// `data-menu-open="true"` attribute of the message row.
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
function openMenu(): HTMLElement {
  const menu = actionsMenu()
  if (!menu) throw new Error('no actions menu')
  return menu
}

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

const row = (): HTMLElement => screen.getByTestId('message')
const isHighlighted = (): boolean =>
  row().getAttribute('data-menu-open') === 'true'

it('a message with no menu open is not highlighted', () => {
  expect(isHighlighted()).toBe(false)
})

it('the message shows a highlight while its long-press menu is open', () => {
  hold(screen.getByText(TEXT), 600)

  expect(actionsMenu()).not.toBeNull()
  expect(isHighlighted()).toBe(true)
})

it('the message shows the highlight while its right-click menu is open', () => {
  fireEvent.contextMenu(screen.getByText(TEXT), { clientX: 120, clientY: 200 })

  expect(isHighlighted()).toBe(true)
})

it('the highlight is gone once the menu closes', () => {
  hold(screen.getByText(TEXT), 600)
  expect(isHighlighted()).toBe(true)

  fireEvent.keyDown(openMenu(), { key: 'Escape' })
  act(() => {
    jest.advanceTimersByTime(1000)
  })

  expect(actionsMenu()).toBeNull()
  expect(isHighlighted()).toBe(false)
})
