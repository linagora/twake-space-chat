/** @jest-environment jsdom */
// Clément, 2026-12-03: a table that must be scrolled cannot be understood.
// Every table of a message, and of the caption of an album, opens in a window
// (as a code block does); `t` answers its key.
import { fireEvent, screen, within } from '@testing-library/react'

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
const TABLE =
  '<table><thead><tr><th>Name</th><th>State</th></tr></thead><tbody><tr><td>dev</td><td>up</td></tr></tbody></table>'

beforeAll(() => {
  stubMediaBrowser()
})

function renderMessage(overrides: Partial<Message>): void {
  const message = aMessage({ id: '$m', ...overrides })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
}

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

function renderAlbum(caption: Partial<Message>): void {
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
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

describe.each([
  [
    'a message',
    (html: string | null) => {
      renderMessage({ text: 'x', html })
    }
  ],
  [
    'the caption of an album',
    (html: string | null) => {
      renderAlbum({ html })
    }
  ]
])('The table in %s', (_where, render) => {
  it('opens in a window from its button, named by the locale keys', () => {
    render(TABLE)

    fireEvent.click(screen.getByRole('button', { name: 'chat.expandTable' }))
    const dialog = screen.getByTestId('table-expand-dialog')

    expect(within(dialog).getByText('chat.tableTitle')).toBeDefined()
    expect(
      within(dialog)
        .getAllByRole('columnheader')
        .map(cell => cell.textContent)
    ).toEqual(['Name', 'State'])
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))
    expect(screen.queryByTestId('table-expand-dialog')).toBeNull()
  })

  it('is not offered when the text holds none', () => {
    render('<p>just words</p>')

    expect(screen.queryByTestId('table-expand')).toBeNull()
  })
})
