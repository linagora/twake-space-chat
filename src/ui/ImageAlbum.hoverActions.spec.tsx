/** @jest-environment jsdom */
// Issue #1246: hovering a bubble of several images (an album) shows no
// actions; only a right click opens the menu. Expected: the same hover
// actions as any other bubble (quick reactions, Reply, « … »), reached from
// the bubble, not only from the exact spot of an image.
//
// jsdom applies no `:hover` rule, so the reveal itself (opacity on hover) is
// the e2e test `album-bubble-hover.e2e.ts`. What jsdom can tell is whether the
// bubble carries the actions the hover reveals: the toolbar of a bubble
// (`message-toolbar`, shown by the hover of `message-hover`) and its quick row
// drawn in the bubble. An album whose only actions sit inside its tiles has
// nothing to reveal when the pointer is on the bubble but not on an image.
import { fireEvent, screen, within } from '@testing-library/react'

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

const photo = {
  kind: 'image' as const,
  name: 'p.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

/** An album of three images (an odd count: the last takes both columns). */
function renderAlbum(
  perMessage: Map<string, MessageActions>,
  options: {
    lastOverrides?: Partial<Message>
    onOpenThread?: (threadId: string) => void
  } = {}
): void {
  const messages = [1, 2, 3].map(index =>
    aMessage({
      id: `$i${String(index)}`,
      text: '',
      attachment: { ...photo, name: `p-${String(index)}.png` },
      sentAt: index,
      ...(index === 3 ? options.lastOverrides : {})
    })
  )
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      onOpenThread={options.onOpenThread}
      actionsFor={message => {
        const own = actions()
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

/** The elements matching `testId` that are not inside an image of the album. */
const outsideTiles = (testId: string): HTMLElement[] =>
  within(screen.getByTestId('image-album'))
    .queryAllByTestId(testId)
    .filter(element => !element.closest('[data-testid="album-tile"]'))

describe('ImageAlbum, the actions of the hover of its bubble (#1246)', () => {
  it('has the toolbar of a bubble, with Reply and « … », as any other message', () => {
    renderAlbum(new Map())
    const toolbar = within(screen.getByTestId('image-album')).getByTestId(
      'message-toolbar'
    )
    expect(
      within(toolbar).getByRole('button', { name: 'chat.reply' })
    ).toBeTruthy()
    expect(
      within(toolbar).getByRole('button', { name: 'chat.actions' })
    ).toBeTruthy()
  })

  it('has the quick reactions of the hover in the bubble, not only over an image', () => {
    renderAlbum(new Map())
    const rows = outsideTiles('message-hover-reactions')
    expect(rows).toHaveLength(1)
    expect(
      within(rows[0] ?? document.body).getAllByRole('button', {
        name: /^React with /
      }).length
    ).toBeGreaterThan(1)
  })

  it('reacts from the quick row of the bubble on the last image, which carries the caption (D89)', () => {
    const perMessage = new Map<string, MessageActions>()
    renderAlbum(perMessage)
    const [row] = outsideTiles('message-hover-reactions')
    fireEvent.click(
      within(row ?? document.body).getByRole('button', {
        name: 'React with 👍'
      })
    )
    expect(perMessage.get('$i3')?.onReact).toHaveBeenCalledWith('👍')
  })

  it('opens the menu from the « … » of the bubble, without a right click', async () => {
    renderAlbum(new Map())
    const toolbar = within(screen.getByTestId('image-album')).getByTestId(
      'message-toolbar'
    )
    fireEvent.click(
      within(toolbar).getByRole('button', { name: 'chat.actions' })
    )
    expect(await screen.findByRole('menu')).toBeTruthy()
  })

  it.each([
    ['unsent', { sendStatus: 'sending' as const }],
    ['deleted', { notice: 'deleted' as const }]
  ])(
    'has no toolbar of the bubble when the last image is %s',
    (_what, lastOverrides) => {
      renderAlbum(new Map(), { lastOverrides })
      expect(outsideTiles('message-toolbar')).toHaveLength(0)
      expect(outsideTiles('message-hover-reactions')).toHaveLength(0)
    }
  )

  it('opens the thread card of the last image from the « … » of the bubble', async () => {
    const onOpenThread = jest.fn()
    renderAlbum(new Map(), { onOpenThread })
    const toolbar = within(screen.getByTestId('image-album')).getByTestId(
      'message-toolbar'
    )
    fireEvent.click(
      within(toolbar).getByRole('button', { name: 'chat.actions' })
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'chat.startThread' })
    )
    expect(onOpenThread).toHaveBeenCalledWith('$i3')
  })

  // Need of 2026-11-20 (Clément): « Start a thread » on the hover too, where
  // the menu offers it; the album goes with its last image (D89)
  it('opens the thread of the last image from « Start a thread » of the hover of the bubble', () => {
    const onOpenThread = jest.fn()
    renderAlbum(new Map(), { onOpenThread })
    const toolbar = within(screen.getByTestId('image-album')).getByTestId(
      'message-toolbar'
    )
    fireEvent.click(
      within(toolbar).getByRole('button', { name: 'chat.startThread' })
    )
    expect(onOpenThread).toHaveBeenCalledTimes(1)
    expect(onOpenThread).toHaveBeenCalledWith('$i3')
  })

  it('offers no « Start a thread » on the hover where no thread opens (a thread window)', () => {
    renderAlbum(new Map())
    const toolbar = within(screen.getByTestId('image-album')).getByTestId(
      'message-toolbar'
    )
    expect(
      within(toolbar).getByRole('button', { name: 'chat.actions' })
    ).toBeTruthy()
    expect(
      within(toolbar).queryByRole('button', { name: 'chat.startThread' })
    ).toBeNull()
  })
})
