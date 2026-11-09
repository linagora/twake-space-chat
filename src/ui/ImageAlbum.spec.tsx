/** @jest-environment jsdom */
// The quick reactions a tile of an album shows on hover stay within the album
// (Bob, 2026-11-09: on the left tile of a message on the left, the row ran out
// of the bubble and off the timeline). A tile of the left column lines the row
// up with its own left edge, so that it grows to the right over the album; a
// tile of the right column with its own right edge, so that it grows left.
import { screen, within } from '@testing-library/react'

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
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'

const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

const anImage = (index: number): Message =>
  aMessage({
    id: `$i${String(index)}`,
    text: '',
    attachment: { ...photo, name: `photo-${String(index)}.png` },
    sentAt: index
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

/** An album of someone else (drawn on the left), of `count` images. */
function renderAlbum(count: number): void {
  stubMediaBrowser()
  const messages = Array.from({ length: count }, (_, index) =>
    anImage(index + 1)
  )
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: messages }
  })
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => actions()}
    />,
    repository
  )
}

const isSet = (value: string): boolean => value !== '' && value !== 'auto'

/** jsdom gives '' for a position the CSS leaves alone: static. */
const isStatic = (element: Element): boolean =>
  ['', 'static'].includes(getComputedStyle(element).position)

/**
 * Where the hover row of a tile is drawn, as the CSS of the page asks for it
 * (jsdom lays nothing out): the box it is placed against (its containing
 * block, the nearest ancestor that is not `position: static`), and the edges
 * of that box it holds on to.
 */
function placementOf(tile: HTMLElement): {
  placedAgainst: Element | null
  holdsLeft: boolean
  holdsRight: boolean
} {
  const row = within(tile).getByRole('toolbar', { name: 'chat.quickReactions' })
  // The floating box of the row: the first one taken out of the flow
  let floating: HTMLElement | null = row
  while (floating && isStatic(floating)) {
    floating = floating.parentElement
  }
  if (!floating || floating === tile) {
    return { placedAgainst: null, holdsLeft: false, holdsRight: false }
  }
  let block = floating.parentElement
  while (block && isStatic(block)) {
    block = block.parentElement
  }
  const style = getComputedStyle(floating)
  return {
    placedAgainst: block,
    holdsLeft: isSet(style.left),
    holdsRight: isSet(style.right)
  }
}

describe('ImageAlbum, the quick reactions of a tile stay within the album', () => {
  it('on a tile of the left column, the row lines up with the left edge of the tile', () => {
    renderAlbum(4)
    const tiles = screen.getAllByTestId('album-tile')

    for (const tile of [tiles[0], tiles[2]]) {
      if (!tile) throw new Error('missing tile')
      const placement = placementOf(tile)
      // Placed against the tile itself, never against the small box of its
      // Reply / « … » pill at its top right
      expect(placement.placedAgainst).toBe(tile)
      expect(placement.holdsLeft).toBe(true)
      // Grows to the right, over the album
      expect(placement.holdsRight).toBe(false)
    }
  })

  it('on a tile of the right column, the row lines up with the right edge of the tile', () => {
    renderAlbum(4)
    const tiles = screen.getAllByTestId('album-tile')

    for (const tile of [tiles[1], tiles[3]]) {
      if (!tile) throw new Error('missing tile')
      const placement = placementOf(tile)
      expect(placement.placedAgainst).toBe(tile)
      expect(placement.holdsRight).toBe(true)
      // Grows to the left, over the album
      expect(placement.holdsLeft).toBe(false)
    }
  })
})
