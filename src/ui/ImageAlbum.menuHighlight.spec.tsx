/** @jest-environment jsdom */
// D927 (Clément, 2026-12-14): while the contextual menu of a message is open
// (long press on a phone, or right click), the message shows a selected
// state, so the user sees which message the menu is about. A text message
// does it (MessageItem.menuHighlight.spec.tsx); an album of images must too:
// whichever part of it opened the menu, a tile or its caption, its row
// carries `data-menu-open="true"` while the menu is open, and not after.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { emoji?: string }) =>
      key === 'chat.react' ? `React with ${String(params?.emoji)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'
const CAPTION = 'Held under the finger, the caption'

const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

/** Three images; the caption, when given, goes with the last one (D89). */
const album = (caption: string): Message[] =>
  [1, 2, 3].map(index =>
    aMessage({
      id: `$i${String(index)}`,
      text: index === 3 ? caption : '',
      attachment: { ...photo, name: `photo-${String(index)}.png` },
      sentAt: index
    })
  )

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderAlbum(caption = ''): void {
  stubMediaBrowser()
  const messages = album(caption)
  const perMessage = new Map<string, MessageActions>()
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={message => {
        const own = perMessage.get(message.id) ?? actions()
        perMessage.set(message.id, own)
        return own
      }}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

/** A pointer event of `pointerType` (jsdom has no PointerEvent). */
function pointer(target: Element, type: string, x: number, y: number): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y
  })
  Object.defineProperty(event, 'pointerType', { value: 'touch' })
  fireEvent(target, event)
}

/** A finger held on `target` for `ms`, then lifted. */
function hold(target: Element, ms: number): void {
  pointer(target, 'pointerdown', 120, 200)
  act(() => {
    jest.advanceTimersByTime(ms)
  })
  pointer(target, 'pointerup', 120, 200)
}

/** The image of the tile at `index`, where the finger goes. */
function imageOf(index: number): HTMLElement {
  const tile = screen.getAllByTestId('album-tile')[index]
  if (!tile) throw new Error(`missing tile ${String(index)}`)
  return within(tile).getByRole('button', { name: 'chat.openImage' })
}

const menu = (): HTMLElement | null =>
  screen.queryByRole('menu', { name: 'chat.actions' })
const isHighlighted = (): boolean =>
  screen.getByTestId('image-album').getAttribute('data-menu-open') === 'true'

/** Closes the open menu with Escape and lets it leave. */
function closeMenu(): void {
  const open = menu()
  if (!open) throw new Error('no actions menu to close')
  fireEvent.keyDown(open, { key: 'Escape' })
  act(() => {
    jest.advanceTimersByTime(1000)
  })
}

beforeEach(() => {
  jest.useFakeTimers()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('an album with no caption', () => {
  beforeEach(() => {
    renderAlbum()
  })

  it('with no menu open is not highlighted', () => {
    expect(menu()).toBeNull()
    expect(isHighlighted()).toBe(false)
  })

  it.each([
    ['first', 0],
    ['second', 1],
    ['last', 2]
  ])('a long press on the %s tile highlights the album', (_name, index) => {
    hold(imageOf(index), 600)

    expect(menu()).not.toBeNull()
    expect(isHighlighted()).toBe(true)
  })

  it('a right click on a tile highlights the album', () => {
    fireEvent.contextMenu(imageOf(1), { clientX: 120, clientY: 200 })

    expect(menu()).not.toBeNull()
    expect(isHighlighted()).toBe(true)
  })

  it('the highlight is gone once the menu of a tile closes', () => {
    hold(imageOf(0), 600)
    expect(isHighlighted()).toBe(true)

    closeMenu()

    expect(menu()).toBeNull()
    expect(isHighlighted()).toBe(false)
  })

  it('a short tap on a tile highlights nothing', () => {
    hold(imageOf(0), 200)

    expect(menu()).toBeNull()
    expect(isHighlighted()).toBe(false)
  })
})

describe('an album with a caption', () => {
  beforeEach(() => {
    renderAlbum(CAPTION)
  })

  it('a long press on the caption opens the menu and highlights the album', () => {
    hold(screen.getByText(CAPTION), 600)

    expect(menu()).not.toBeNull()
    expect(isHighlighted()).toBe(true)
  })

  it('a right click on the caption highlights the album', () => {
    fireEvent.contextMenu(screen.getByText(CAPTION), {
      clientX: 120,
      clientY: 200
    })

    expect(menu()).not.toBeNull()
    expect(isHighlighted()).toBe(true)
  })

  it('the highlight is gone once the menu of the caption closes', () => {
    hold(screen.getByText(CAPTION), 600)
    expect(isHighlighted()).toBe(true)

    closeMenu()

    expect(menu()).toBeNull()
    expect(isHighlighted()).toBe(false)
  })

  it('a long press on a tile highlights the album, and not after Escape', () => {
    hold(imageOf(0), 600)
    expect(isHighlighted()).toBe(true)

    closeMenu()

    expect(isHighlighted()).toBe(false)
  })
})
