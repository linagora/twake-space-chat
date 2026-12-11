/** @jest-environment jsdom */
// Short screen mode, PR 1 (need of 2026-12-02, point 5): an album too has its
// seen avatars beside its bubble, on the side of its toolbar, on a short
// screen; under it on a normal one. The pointer on a tile (toolbar hidden,
// avatars shown) is a hover: `e2e/tests/short-screen-messages.e2e.ts`.
import { screen, within } from '@testing-library/react'

import { type MessageReader } from '@/domain/message'
import { DensityProvider } from '@/ds/Density/Density'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { sideOf, stubScreen } from '@/test/shortScreen'

import { ImageAlbum } from './ImageAlbum'
import { saveDisplayPreferences } from './displayPreferences'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'
const photo = {
  kind: 'image' as const,
  name: 'p.png',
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
const reader = (name: string): MessageReader => ({
  userId: `@${name.toLowerCase()}:t`,
  name,
  avatarUrl: null,
  readAt: 9
})

function renderAlbum(
  isShort: boolean,
  isOwn: boolean,
  isCompact: boolean,
  seenStyle: 'avatars' | 'names' | 'ticks' = 'avatars',
  withReaders = true,
  isRead = true
): void {
  stubMediaBrowser()
  stubScreen(isShort)
  saveDisplayPreferences({
    seenStyle,
    bubbleAlign: 'own-right',
    density: isCompact ? 'compact' : 'comfortable'
  })
  const messages = [1, 2].map(index =>
    aMessage({
      id: `$i${String(index)}`,
      text: '',
      isOwn,
      isReadByOthers: isRead,
      attachment: { ...photo, name: `p-${String(index)}.png` },
      sentAt: index,
      ...(withReaders && index === 2
        ? { lastReadBy: [reader('Ana'), reader('Ben')] }
        : {})
    })
  )
  renderInChatApp(
    <DensityProvider compact={isCompact}>
      <ImageAlbum
        roomId={ROOM}
        messages={messages}
        isFirstOfGroup
        isLastOfGroup
        actionsFor={() => actions()}
      />
    </DensityProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

const album = (): HTMLElement => screen.getByTestId('image-album')
const bubble = (): HTMLElement => within(album()).getByTestId('message-bubble')
const seenBy = (): HTMLElement => within(album()).getByTestId('seen-by')
const toolbar = (): HTMLElement => {
  const [last] = within(album()).getAllByTestId('message-toolbar').reverse()
  if (!last) throw new Error('no toolbar')
  return last
}

describe.each([
  ['comfortable', false],
  ['compact', true]
])('the seen avatars of an album, %s', (_, isCompact) => {
  it.each([
    ['of someone else', false, 'right'],
    ['of the user, on the right', true, 'left']
  ] as const)(
    'stand beside its bubble %s, on the side of its toolbar, on a short screen',
    (_whose, isOwn, side) => {
      renderAlbum(true, isOwn, isCompact)

      expect(sideOf(bubble(), seenBy())).toBe(side)
      expect(sideOf(bubble(), toolbar())).toBe(side)
    }
  )

  it('stand under its bubble on a normal screen (regression guard)', () => {
    renderAlbum(false, false, isCompact)

    expect(sideOf(bubble(), seenBy())).toBe('under')
  })
})

describe('the read tick of an own album', () => {
  it.each(['avatars', 'names'] as const)(
    'is not shown when the readers show (%s)',
    seen => {
      renderAlbum(false, true, false, seen)

      expect(within(album()).getByTestId('seen-by')).toBeTruthy()
      expect(within(album()).queryByTestId('read-ticks')).toBeNull()
    }
  )

  it.each(['avatars', 'names'] as const)(
    'is not shown on an album nobody read (%s)',
    seen => {
      renderAlbum(false, true, false, seen, false, false)

      expect(within(album()).queryByTestId('read-ticks')).toBeNull()
    }
  )

  it.each(['avatars', 'names'] as const)(
    'is not shown when the album is read by others with no reader on it (%s)',
    seen => {
      renderAlbum(false, true, false, seen, false, true)

      expect(within(album()).queryByTestId('read-ticks')).toBeNull()
    }
  )

  it('stays with the ticks style, read or not', () => {
    renderAlbum(false, true, false, 'ticks', false, false)

    expect(
      within(album()).getByTestId('read-ticks').getAttribute('data-read')
    ).toBe('false')
  })

  it('stays read with the ticks style', () => {
    renderAlbum(false, true, false, 'ticks')

    expect(within(album()).getByTestId('read-ticks')).toBeTruthy()
  })
})
