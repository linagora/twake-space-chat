/** @jest-environment jsdom */
// The quick row of the hover is drawn inside the bubble of the message (D493),
// through a portal that reads the box of the bubble. If that box is never
// told, the row would vanish without any error: these specs watch what shows.
import { fireEvent, screen, within } from '@testing-library/react'

import { aMessage, aRoom } from '@/test/builders'
import { px } from '@/test/cssPx'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'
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

function renderMessage(isOwn: boolean, messageActions: MessageActions): void {
  const message = aMessage({ id: '$m', text: 'hello', sentAt: 1, isOwn })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={messageActions}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
  // The toolbar is mounted for the message the pointer is on
  hoverOn(screen.getByTestId('message'))
}

describe.each([
  ['someone else', false],
  ['the user', true]
])('MessageItem, the quick row of a message of %s', (_who, isOwn) => {
  it('shows in the bubble of the message', () => {
    renderMessage(isOwn, actions())
    const row = screen.getByTestId('message-hover-reactions')
    expect(screen.getByTestId('message-bubble').contains(row)).toBe(true)
  })

  it('offers the quick reactions and sends the one clicked', () => {
    const messageActions = actions()
    renderMessage(isOwn, messageActions)
    const row = screen.getByTestId('message-hover-reactions')
    const buttons = within(row).getAllByRole('button', {
      name: /^React with /
    })
    expect(buttons.length).toBeGreaterThan(1)
    fireEvent.click(within(row).getByRole('button', { name: 'React with 👍' }))
    expect(messageActions.onReact).toHaveBeenCalledWith('👍')
  })
})

// How far the row starts from the left edge of the bubble: its `left` plus its
// left margin, whichever the code uses (jsdom has no layout: the style is read)
const startOffset = (row: HTMLElement): number => {
  const style = getComputedStyle(row)
  return (px(style.left) || 0) + (px(style.marginLeft) || 0)
}

describe('MessageItem, the quick row against the left edge of the bubble', () => {
  it('of someone else starts 8 px to the right of the bubble edge, not flush with it', () => {
    renderMessage(false, actions())
    expect(startOffset(screen.getByTestId('message-hover-reactions'))).toBe(8)
  })

  it('of the user keeps the right edge of its bubble, no left offset (D677)', () => {
    renderMessage(true, actions())
    expect(startOffset(screen.getByTestId('message-hover-reactions'))).toBe(0)
  })
})

describe('ImageAlbum, the quick row of a tile', () => {
  it('of a tile stays in its own tile; the bubble has one row of its own outside the tiles', () => {
    const photo = {
      kind: 'image' as const,
      name: 'p.png',
      mimeType: 'image/png',
      size: 1000,
      isEncrypted: false,
      dimensions: { width: 320, height: 180 },
      duration: null
    }
    const messages = [1, 2].map(index =>
      aMessage({
        id: `$i${String(index)}`,
        text: '',
        attachment: { ...photo, name: `p-${String(index)}.png` },
        sentAt: index
      })
    )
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
    const rows = screen.getAllByTestId('message-hover-reactions')
    const inTiles = rows.filter(row =>
      row.closest('[data-testid="album-tile"]')
    )
    // Each tile keeps its own row inside it; the bubble has exactly one more,
    // outside the tiles (#1246)
    expect(inTiles).toHaveLength(messages.length)
    for (const tile of screen.getAllByTestId('album-tile')) {
      expect(
        within(tile).getAllByTestId('message-hover-reactions')
      ).toHaveLength(1)
    }
    expect(rows).toHaveLength(messages.length + 1)
  })
})
