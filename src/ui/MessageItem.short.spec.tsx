/** @jest-environment jsdom */
// Short screen mode, PR 1 (need of 2026-12-02, mockups apres.png / survolA.png,
// approved by Clément « Go A »): on a wide screen that is not tall, with a
// mouse, a message takes less height.
//  2. The time sits on the line of a one-line plain text; with a text on
//     several lines, reactions or children, it keeps its own line.
//  4. The seen avatars (« avatars » style) stand beside the bubble at its foot,
//     on the side of its toolbar: right for others, left for a message drawn
//     on the right; « names » stays under the bubble, « ticks » shows nothing.
//  5. A message without toolbar (deleted, sending, selection) keeps them.
// jsdom lays nothing out and has no :hover: the swap on hover, its absence of
// shift and the real heights are in `e2e/tests/short-screen-messages.e2e.ts`.
import { screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Attachment } from '@/domain/attachment'
import { type Message, type MessageReader } from '@/domain/message'
import { DensityProvider } from '@/ds/Density/Density'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { sharesALine, sideOf, stubScreen, timeNode } from '@/test/shortScreen'

import { MessageItem } from './MessageItem'
import { saveDisplayPreferences, type SeenStyle } from './displayPreferences'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!r'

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
  readAt: 5
})
const READERS = [reader('Ana'), reader('Ben')]

const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

interface Setup {
  isShort: boolean
  isCompact?: boolean
  seen?: SeenStyle
  isAllLeft?: boolean
  withActions?: boolean
}

function renderMessage(
  overrides: Partial<Message>,
  { isShort, isCompact = false, seen, isAllLeft, withActions = true }: Setup
): void {
  stubMediaBrowser()
  stubScreen(isShort)
  saveDisplayPreferences({
    density: isCompact ? 'compact' : 'comfortable',
    seenStyle: seen ?? 'ticks',
    bubbleAlign: isAllLeft ? 'left' : 'own-right'
  })
  const message = aMessage({ id: '$m', text: 'Hello there', ...overrides })
  renderInChatApp(
    <I18nProvider lang="en">
      <DensityProvider compact={isCompact}>
        <MessageItem
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
          actions={withActions ? actions() : undefined}
        />
      </DensityProvider>
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
}

const bubble = (): HTMLElement => screen.getByTestId('message-bubble')
const seenBy = (): HTMLElement => screen.getByTestId('seen-by')
/** The toolbar keeps its place when empty (no action: nothing to press). */
const toolbarButtons = (): HTMLElement[] =>
  within(screen.getByTestId('message-toolbar')).queryAllByRole('button')

const DENSITIES = [
  ['comfortable', false],
  ['compact', true]
] as const

describe.each(DENSITIES)('the time of a message, %s', (_, isCompact) => {
  it('is on the line of a one-line text on a short screen', async () => {
    renderMessage({ text: 'Hello there' }, { isShort: true, isCompact })

    const text = await screen.findByText('Hello there')
    expect(sharesALine(text, timeNode(bubble()))).toBe(true)
  })

  it('keeps its own line under a text of several lines', async () => {
    renderMessage(
      { text: 'first line\nsecond line' },
      { isShort: true, isCompact }
    )

    const text = await screen.findByText(/first line/)
    expect(sharesALine(text, timeNode(bubble()))).toBe(false)
  })

  it('keeps its own line when the message has reactions', async () => {
    renderMessage(
      {
        text: 'Hello there',
        reactions: [
          {
            key: '👍',
            count: 1,
            ownReactionId: null,
            senders: [{ name: 'Ana', avatarUrl: null }]
          }
        ]
      },
      { isShort: true, isCompact }
    )

    const text = await screen.findByText('Hello there')
    expect(sharesALine(text, timeNode(bubble()))).toBe(false)
  })

  it('keeps its own line under an attachment', async () => {
    renderMessage(
      { text: 'Hello there', attachment: photo },
      { isShort: true, isCompact }
    )

    const text = await screen.findByText('Hello there')
    expect(sharesALine(text, timeNode(bubble()))).toBe(false)
  })

  it('stays on its own line on a normal screen (as since 2026-11-23)', async () => {
    renderMessage({ text: 'Hello there' }, { isShort: false, isCompact })

    const text = await screen.findByText('Hello there')
    expect(sharesALine(text, timeNode(bubble()))).toBe(false)
  })
})

describe.each(DENSITIES)('the seen avatars, %s', (_, isCompact) => {
  const readBy = { lastReadBy: READERS }

  it.each([
    ['of someone else', { isOwn: false }, 'right'],
    ['of the user, on the right', { isOwn: true }, 'left']
  ] as const)(
    'stand beside the bubble %s, on the side of its toolbar, on a short screen',
    async (_whose, own, side) => {
      renderMessage(
        { ...readBy, ...own },
        { isShort: true, isCompact, seen: 'avatars' }
      )

      await screen.findByText('Hello there')
      expect(sideOf(bubble(), seenBy())).toBe(side)
      expect(sideOf(bubble(), screen.getByTestId('message-toolbar'))).toBe(side)
    }
  )

  it.each([
    [
      'of someone else, left of its slot, against the bubble',
      { isOwn: false },
      'start'
    ],
    [
      'of the user, right of its slot, against the bubble',
      { isOwn: true },
      'end'
    ]
  ] as const)(
    'hold the bubble side of the slot, not its centre: %s',
    async (_whose, own, edge) => {
      renderMessage(
        { ...readBy, ...own },
        { isShort: true, isCompact, seen: 'avatars' }
      )

      await screen.findByText('Hello there')
      const wrapper = seenBy().closest<HTMLElement>('[data-message-seen]')
      const slot = wrapper?.parentElement
      expect(wrapper).not.toBeNull()
      // justify-self of the avatars, else justify-items of the slot
      const raw =
        getComputedStyle(wrapper as Element).justifySelf ||
        getComputedStyle(slot as Element).justifyItems
      const held = {
        start: 'start',
        'flex-start': 'start',
        left: 'start',
        end: 'end',
        'flex-end': 'end',
        right: 'end'
      }[raw]
      expect({ raw, held }).toEqual({ raw, held: edge })
    }
  )

  it('are under the text of the user too, on the left with its tick, when all messages are on the left (a flat row, no bubble)', async () => {
    renderMessage(
      { ...readBy, isOwn: true },
      { isShort: true, isCompact, seen: 'avatars', isAllLeft: true }
    )

    const text = await screen.findByText('Hello there')
    expect(screen.queryByTestId('message-bubble')).toBeNull()
    expect(
      Boolean(
        text.compareDocumentPosition(seenBy()) &
        Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
    const place = seenBy().closest('[data-message-seen]')
    if (!place) throw new Error('no place for the seen avatars')
    expect(['flex-end', 'end', 'right']).not.toContain(
      getComputedStyle(place).alignSelf
    )
  })

  it('share the slot of the toolbar: one box, which the bubble is not in', async () => {
    renderMessage(readBy, { isShort: true, isCompact, seen: 'avatars' })

    await screen.findByText('Hello there')
    const toolbar = screen.getByTestId('message-toolbar')
    let slot: HTMLElement | null = seenBy().parentElement
    while (slot && !slot.contains(toolbar)) slot = slot.parentElement
    expect(slot).not.toBeNull()
    expect(slot?.contains(bubble())).toBe(false)
  })

  it('are shown at rest and still say who has seen the message', async () => {
    renderMessage(readBy, { isShort: true, isCompact, seen: 'avatars' })

    await screen.findByText('Hello there')
    expect(getComputedStyle(seenBy()).opacity).not.toBe('0')
    expect(
      screen.getByRole('img', { name: 'Seen by Ana and Ben' })
    ).toBeTruthy()
  })

  it('are no button, as before', async () => {
    renderMessage(readBy, { isShort: true, isCompact, seen: 'avatars' })

    await screen.findByText('Hello there')
    expect(screen.getByTestId('seen-by').querySelector('button, a')).toBeNull()
  })

  it('stay beside the bubble of a message with no toolbar (no actions)', async () => {
    renderMessage(readBy, {
      isShort: true,
      isCompact,
      seen: 'avatars',
      withActions: false
    })

    await screen.findByText('Hello there')
    expect(toolbarButtons()).toHaveLength(0)
    expect(sideOf(bubble(), seenBy())).toBe('right')
    expect(getComputedStyle(seenBy()).opacity).not.toBe('0')
  })

  it('stay beside the bubble of a message still sending', async () => {
    renderMessage(
      { ...readBy, isOwn: true, sendStatus: 'sending' },
      { isShort: true, isCompact, seen: 'avatars' }
    )

    await screen.findByText('Hello there')
    expect(toolbarButtons()).toHaveLength(0)
    expect(sideOf(bubble(), seenBy())).toBe('left')
  })

  it('stay beside the bubble of a deleted message', async () => {
    renderMessage(
      { ...readBy, isOwn: true, notice: 'deleted', text: '' },
      { isShort: true, isCompact, seen: 'avatars' }
    )

    await screen.findByTestId('notice-deleted')
    expect(toolbarButtons()).toHaveLength(0)
    expect(sideOf(bubble(), seenBy())).toBe('left')
  })

  it('stay under the bubble on a normal screen (regression guard)', async () => {
    renderMessage(readBy, { isShort: false, isCompact, seen: 'avatars' })

    await screen.findByText('Hello there')
    expect(sideOf(bubble(), seenBy())).toBe('under')
  })
})

describe('the toolbar of a message, on a normal screen (regression guard)', () => {
  it.each([
    ['someone else', false, 'right'],
    ['the user, on the right', true, 'left']
  ] as const)('stays beside the bubble of %s', async (_whose, isOwn, side) => {
    renderMessage({ isOwn }, { isShort: false })

    await screen.findByText('Hello there')
    expect(sideOf(bubble(), screen.getByTestId('message-toolbar'))).toBe(side)
  })
})

describe('the other styles of who has seen a message', () => {
  const readBy = { lastReadBy: READERS }

  it('« names » stays under the bubble on a short screen', async () => {
    renderMessage(readBy, { isShort: true, seen: 'names' })

    await screen.findByText('Hello there')
    expect(sideOf(bubble(), seenBy())).toBe('under')
    expect(seenBy().textContent).toBe('Seen by Ana and Ben')
  })

  it('« names » stays under the bubble of the user too', async () => {
    renderMessage({ ...readBy, isOwn: true }, { isShort: true, seen: 'names' })

    await screen.findByText('Hello there')
    expect(sideOf(bubble(), seenBy())).toBe('under')
  })

  it('« ticks » shows no avatar and no name on a short screen', async () => {
    renderMessage({ ...readBy, isOwn: true }, { isShort: true, seen: 'ticks' })

    await screen.findByText('Hello there')
    expect(screen.queryByTestId('seen-by')).toBeNull()
    expect(screen.getByTestId('message-toolbar')).toBeTruthy()
  })
})

describe.each([
  ['bubbles', false],
  ['all on the left', true]
])('the read tick of an own message, layout: %s', (_, isAllLeft) => {
  const own = { isOwn: true, isReadByOthers: true }

  it.each(['avatars', 'names'] as const)(
    'is not shown when the readers show (%s): they already say it was read',
    async seen => {
      renderMessage(
        { ...own, lastReadBy: READERS },
        { isShort: false, seen, isAllLeft }
      )

      await screen.findByText('Hello there')
      expect(screen.getByTestId('seen-by')).toBeTruthy()
      expect(screen.queryByTestId('read-ticks')).toBeNull()
    }
  )

  it.each(['avatars', 'names'] as const)(
    'is not shown on an older message read by others with no reader on it (%s)',
    async seen => {
      renderMessage(own, { isShort: false, seen, isAllLeft })

      await screen.findByText('Hello there')
      expect(screen.queryByTestId('read-ticks')).toBeNull()
    }
  )

  it('stays with the ticks style, readers or not', async () => {
    renderMessage(
      { ...own, lastReadBy: READERS },
      { isShort: false, seen: 'ticks', isAllLeft }
    )

    await screen.findByText('Hello there')
    expect(screen.getByTestId('read-ticks').getAttribute('data-read')).toBe(
      'true'
    )
  })

  it.each(['avatars', 'names'] as const)(
    'is not shown on a message nobody read (%s)',
    async seen => {
      renderMessage(
        { isOwn: true, isReadByOthers: false },
        { isShort: false, seen, isAllLeft }
      )

      await screen.findByText('Hello there')
      expect(screen.queryByTestId('read-ticks')).toBeNull()
    }
  )

  it('keeps the sent tick of a message nobody read with the ticks style', async () => {
    renderMessage(
      { isOwn: true, isReadByOthers: false },
      { isShort: false, seen: 'ticks', isAllLeft }
    )

    await screen.findByText('Hello there')
    expect(screen.getByTestId('read-ticks').getAttribute('data-read')).toBe(
      'false'
    )
  })

  it('keeps the clock of a message still sending', async () => {
    renderMessage(
      { isOwn: true, sendStatus: 'sending' },
      { isShort: false, seen: 'avatars', isAllLeft }
    )

    await screen.findByText('Hello there')
    expect(screen.getByTestId('message-sending')).toBeTruthy()
  })
})
