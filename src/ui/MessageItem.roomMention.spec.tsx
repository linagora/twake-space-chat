/** @jest-environment jsdom */
// Clément, 2026-12-02: « @room » pings the reader but did not stand out. In
// every bubble (own ones too: everyone includes the reader), in plain and in
// formatted text, and in the caption of an album, it is drawn in orange as a
// mention of the reader (D823), and it is clickable as the other mentions: it
// goes through `onOpenProfile('@room', 'mention')`, up to the screen that
// opens the info of the room.
import { fireEvent, screen } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const ME = '@a:localhost'
const BOB = '@bob:localhost'

beforeAll(() => {
  stubMediaBrowser()
})

const link = (userId: string, text: string): string =>
  `<a href="https://matrix.to/#/${userId}">${text}</a>`

const hue = (colour: string): number => {
  const [r, g, b] = (/(\d+),\s*(\d+),\s*(\d+)/.exec(colour) ?? [])
    .slice(1)
    .map(n => Number(n) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

/** Orange to yellow, the colour of a mention of the reader. */
const expectOrange = (element: Element | null): void => {
  expect(element).not.toBeNull()
  const colour = getComputedStyle(element ?? document.body).color
  const h = hue(colour.startsWith('#') ? hex(colour) : colour)
  expect(h).toBeGreaterThanOrEqual(15)
  expect(h).toBeLessThanOrEqual(60)
}
const hex = (colour: string): string => {
  const full =
    colour.length === 4
      ? colour
          .slice(1)
          .split('')
          .map(c => c + c)
          .join('')
      : colour.slice(1)
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16))
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
}

const roomPill = (): Element | null =>
  document.querySelector('[data-mention-room]')

function renderMessage(
  overrides: Partial<Message>,
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
): void {
  const message = aMessage({ id: '$m', ...overrides })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      onOpenProfile={onOpenProfile}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
}

describe.each([
  ['someone else', false],
  ['the reader', true]
])('MessageItem, « @room » in a message of %s', (_who, isOwn) => {
  const sender = isOwn ? ME : '@carol:localhost'

  it('is an orange pill in plain text', () => {
    renderMessage({
      isOwn,
      senderId: sender,
      text: 'hey @room, look',
      html: null,
      mentionsRoom: true
    })

    expect(roomPill()?.textContent).toBe('@room')
    expectOrange(roomPill())
  })

  it('is an orange pill in formatted text', () => {
    renderMessage({
      isOwn,
      senderId: sender,
      text: 'hey (@room), look',
      html: 'hey (<b>@room</b>), look',
      mentionsRoom: true
    })

    expect(roomPill()?.textContent).toBe('@room')
    expectOrange(roomPill())
  })

  it('opens the room through the profile handler as « @room », by click', () => {
    const onOpenProfile = jest.fn()
    renderMessage(
      {
        isOwn,
        senderId: sender,
        text: 'hey @room',
        html: null,
        mentionsRoom: true
      },
      onOpenProfile
    )

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(onOpenProfile).toHaveBeenCalledWith('@room', 'mention')
  })
})

describe('MessageItem, « @room » in a message that does not name everyone', () => {
  it('stays plain text', () => {
    renderMessage({ text: 'hey @room', html: null }, jest.fn())

    expect(roomPill()).toBeNull()
    expect(screen.queryByRole('button', { name: '@room' })).toBeNull()
  })
})

describe('MessageItem, « @ » before the name of a person', () => {
  it('shows in a bubble by the attribute of the pill, the text unchanged', () => {
    renderMessage({
      text: 'hi bob',
      html: `hi ${link(BOB, 'bob')}`
    })

    const pill = screen.getByRole('link', { name: 'bob' })
    expect(pill.getAttribute('data-mention')).toBe('@')
    expect(pill.textContent).toBe('bob')
  })
})

// An album: its caption is the text of its last image (D89)
const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}
const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderAlbum(
  caption: Partial<Message>,
  onOpenProfile?: (userId: string, source: 'author' | 'mention') => void
): void {
  const messages = [
    aMessage({
      id: '$i1',
      text: '',
      attachment: { ...photo, name: 'one.png' },
      sentAt: 1
    }),
    aMessage({
      id: '$i2',
      text: 'caption',
      attachment: { ...photo, name: 'two.png' },
      sentAt: 2,
      ...caption
    })
  ]
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => actions()}
      onOpenProfile={onOpenProfile}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

describe('The caption of an album', () => {
  it('draws « @room » as an orange pill, plain or formatted', () => {
    renderAlbum({ text: 'all @room', html: null, mentionsRoom: true })

    expect(roomPill()?.textContent).toBe('@room')
    expectOrange(roomPill())
  })

  it('opens the room by « @room », as a mention', () => {
    const onOpenProfile = jest.fn()
    renderAlbum(
      { text: 'all @room', html: null, mentionsRoom: true },
      onOpenProfile
    )

    fireEvent.click(screen.getByRole('button', { name: '@room' }))

    expect(onOpenProfile).toHaveBeenCalledWith('@room', 'mention')
  })

  it('draws a mention of the reader in orange and one of another person apart', () => {
    renderAlbum({
      text: 'me and bob',
      html: `${link(ME, 'me')} and ${link(BOB, 'bob')}`
    })

    const mine = screen.getByRole('link', { name: 'me' })
    expect(mine.hasAttribute('data-mention')).toBe(true)
    expect(getComputedStyle(mine).color).not.toBe(
      getComputedStyle(screen.getByRole('link', { name: 'bob' })).color
    )
    expectOrange(mine)
  })

  it('shows a mention as a pill with « @ » asked, not a bare link', () => {
    renderAlbum({ text: 'hi bob', html: `hi ${link(BOB, 'bob')}` })

    expect(
      screen.getByRole('link', { name: 'bob' }).getAttribute('data-mention')
    ).toBe('@')
  })
})
