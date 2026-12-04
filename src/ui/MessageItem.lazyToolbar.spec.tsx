/** @jest-environment jsdom */
// Performance, 2026-12-04: every message of a timeline mounted its hover
// toolbar (some 600 React fibers and 50 DOM nodes each, 38 MB for a room of
// 100 messages), hidden by CSS alone. The toolbar (Reply, « … », the quick
// reactions of the hover) is there only for a message the reader engages
// with: the pointer on it, the keyboard on or in it, or a menu of it open.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { aMessage, aRoom } from '@/test/builders'
import { hoverOff, hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    // A reaction is named after its emoji; the other labels are their keys
    t: (key: string, params?: { emoji?: string }) =>
      key === 'chat.react' ? `React with ${String(params?.emoji)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'
const TEXTS = ['first one', 'second one', 'third one']

beforeEach(() => {
  stubMediaBrowser()
})

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderTimeline(): void {
  const messages = TEXTS.map((text, index) =>
    aMessage({ id: `$m${String(index)}`, text, sentAt: index + 1 })
  )
  renderInChatApp(
    <>
      {messages.map(message => (
        <MessageItem
          key={message.id}
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
          actions={actions()}
        />
      ))}
      <button>Elsewhere</button>
    </>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

/** The element, or a failure that says it is missing. */
const present = <T,>(element: T | null | undefined): T => {
  if (element === null || element === undefined)
    throw new Error('element missing')
  return element
}

/** The row of the message, as the timeline's keyboard reaches it. */
const rowOf = (index: number): HTMLElement =>
  present(document.querySelectorAll<HTMLElement>('[data-message]')[index])

const replyIn = (row: HTMLElement): HTMLElement | null =>
  within(row).queryByRole('button', { name: 'chat.reply' })
// hidden: an open menu hides the page behind it from the accessibility tree
const moreIn = (row: HTMLElement): HTMLElement | null =>
  within(row).queryByRole('button', { name: 'chat.actions', hidden: true })
const quickIn = (row: HTMLElement): HTMLElement | null =>
  within(row).queryByRole('toolbar', { name: 'chat.quickReactions' })

describe('MessageItem, the toolbar is mounted for the message the reader engages with', () => {
  it('a timeline nobody hovers nor focuses has no toolbar on any message', () => {
    renderTimeline()

    expect(document.querySelectorAll('[data-message]')).toHaveLength(
      TEXTS.length
    )
    expect(screen.queryAllByRole('button', { name: 'chat.reply' })).toEqual([])
    expect(screen.queryAllByRole('button', { name: 'chat.actions' })).toEqual(
      []
    )
    expect(screen.queryAllByRole('toolbar')).toEqual([])
  })

  it('the pointer on a message gives it Reply, « … » and the quick reactions, and the others none', () => {
    renderTimeline()

    hoverOn(rowOf(1))

    expect(replyIn(rowOf(1))).not.toBeNull()
    expect(moreIn(rowOf(1))).not.toBeNull()
    expect(quickIn(rowOf(1))).not.toBeNull()
    for (const other of [0, 2]) {
      expect(replyIn(rowOf(other))).toBeNull()
      expect(moreIn(rowOf(other))).toBeNull()
      expect(quickIn(rowOf(other))).toBeNull()
    }
  })

  it('the pointer leaving the message takes its toolbar away', () => {
    renderTimeline()
    hoverOn(rowOf(1))
    expect(replyIn(rowOf(1))).not.toBeNull()

    hoverOff(rowOf(1))

    expect(screen.queryAllByRole('button', { name: 'chat.reply' })).toEqual([])
    expect(screen.queryAllByRole('toolbar')).toEqual([])
  })

  it('the pointer going from one message to the next moves the toolbar with it', () => {
    renderTimeline()
    hoverOn(rowOf(0))
    hoverOff(rowOf(0))
    hoverOn(rowOf(2))

    expect(replyIn(rowOf(2))).not.toBeNull()
    expect(replyIn(rowOf(0))).toBeNull()
    expect(screen.getAllByRole('button', { name: 'chat.reply' })).toHaveLength(
      1
    )
  })

  it('the keyboard on a message gives it its toolbar, the others none', () => {
    renderTimeline()

    act(() => {
      rowOf(2).focus()
    })

    expect(replyIn(rowOf(2))).not.toBeNull()
    expect(screen.getAllByRole('button', { name: 'chat.reply' })).toHaveLength(
      1
    )
  })

  it('the arrows move the keyboard between the buttons of the toolbar of the focused message', () => {
    renderTimeline()
    act(() => {
      rowOf(0).focus()
    })
    const bar = rowOf(0).querySelector<HTMLElement>('[data-message-toolbar]')
    const buttons = within(present(bar)).getAllByRole('button')
    expect(buttons.length).toBeGreaterThanOrEqual(2)
    // The keyboard is on this message alone
    expect(screen.getAllByRole('button', { name: 'chat.reply' })).toHaveLength(
      1
    )
    act(() => {
      buttons[0]?.focus()
    })

    fireEvent.keyDown(present(buttons[0]), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(buttons[1])
    fireEvent.keyDown(present(buttons[1]), { key: 'End' })
    expect(document.activeElement).toBe(buttons[buttons.length - 1])
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' })
    expect(document.activeElement).toBe(buttons[0])
    // The toolbar stayed while the keyboard moved inside it
    expect(replyIn(rowOf(0))).not.toBeNull()
  })

  it('the keyboard leaving the message takes its toolbar away', () => {
    renderTimeline()
    act(() => {
      rowOf(0).focus()
    })
    expect(replyIn(rowOf(0))).not.toBeNull()

    act(() => {
      screen.getByRole('button', { name: 'Elsewhere' }).focus()
    })

    expect(screen.queryAllByRole('button', { name: 'chat.reply' })).toEqual([])
  })

  it('the toolbar stays while the « … » menu is open, the pointer gone, and leaves when it closes', () => {
    renderTimeline()
    hoverOn(rowOf(1))
    fireEvent.click(present(moreIn(rowOf(1))), { detail: 1 })
    expect(screen.getByRole('menu', { name: 'chat.actions' })).not.toBeNull()

    hoverOff(rowOf(1))

    expect(moreIn(rowOf(1))).not.toBeNull()
    expect(screen.getByRole('menu', { name: 'chat.actions' })).not.toBeNull()

    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape'
      })
    })
    act(() => {
      screen.getByRole('button', { name: 'Elsewhere' }).focus()
    })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.queryAllByRole('button', { name: 'chat.reply' })).toEqual([])
  })

  it('a right click on a message opens the menu of its « … » with the same items, with no hover before', () => {
    renderTimeline()
    hoverOn(rowOf(0))
    fireEvent.click(present(moreIn(rowOf(0))), { detail: 1 })
    const viaButton = within(screen.getByRole('menu', { name: 'chat.actions' }))
      .getAllByRole('menuitem')
      .map(item => item.textContent)
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape'
    })
    hoverOff(rowOf(0))
    act(() => {
      screen.getByRole('button', { name: 'Elsewhere' }).focus()
    })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.queryAllByRole('toolbar')).toEqual([])

    fireEvent.contextMenu(rowOf(0), { button: 2, clientX: 120, clientY: 200 })

    const viaRightClick = within(
      screen.getByRole('menu', { name: 'chat.actions' })
    )
      .getAllByRole('menuitem')
      .map(item => item.textContent)
    expect(viaRightClick).toEqual(viaButton)
  })
})
