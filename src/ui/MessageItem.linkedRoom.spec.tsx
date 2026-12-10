/** @jest-environment jsdom */
// Clément, 2026-12-03: a link to a ROOM (Twake Chat `/rooms/<id>?via=`, or
// matrix.to to `!id` or `#alias`) showed as a bare URL. It shows a card of
// the room, of the family of the card of a linked message (D827): avatar,
// name, « kind · N members », the topic cut at two lines, and ONE button by
// reader: Open (in the room list, nothing asked), Join (open room), Ask
// (on request, then « Request sent »), « Request sent » (already asked), none
// (« Private room »: the server cannot tell private from missing). In an
// encrypted room the summary of a room the reader is not in is never asked
// (D211): « Room link » with « View ». A link with an event keeps its card of
// a message, which wins; one card per message; the room card wins over the web
// preview. Written for the need, red until the card exists.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { messageLink, roomLink } from '@/domain/permalink'
import { type Room } from '@/domain/room'
import { type PublicRoom } from '@/domain/roomManagement'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { ToastHost } from './toasts'

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/' })
}))

const HERE = '!here:twake.test'
/** A room of the list, and rooms of another server the reader is not in. */
const KNOWN = '!known:twake.test'
const CLUB = '!club:other.org'
const CLUB_ALIAS = '#club:other.org'
const SECRET = '!secret:other.org'
const PICTURE = 'mxc://other.org/club'
const TOPIC = 'Where the club meets every Friday.'

const via = ['other.org']
const linkOf = (roomId: string, servers: readonly string[] = via): string =>
  roomLink(window.location.origin, roomId, servers)
const CLUB_LINK = linkOf(CLUB)
const CLUB_MATRIX_TO = `https://matrix.to/#/${encodeURIComponent(CLUB)}?via=other.org`
const CLUB_ALIAS_MATRIX_TO = `https://matrix.to/#/${encodeURIComponent(CLUB_ALIAS)}`
/** Where a click on the link goes today. */
const CLUB_TARGET = `/rooms/${encodeURIComponent(CLUB)}?via=other.org`
const WEB = 'https://example.org/page'

type Described = PublicRoom & { avatarUrl?: string | null }
const club = (overrides: Partial<Described> = {}): Described => ({
  roomId: CLUB,
  alias: CLUB_ALIAS,
  name: 'Club',
  topic: TOPIC,
  memberCount: 12,
  access: 'open',
  kind: 'channel',
  avatarUrl: PICTURE,
  ...overrides
})

interface Seed {
  /** What the homeserver can describe (summary); default: the club. */
  described?: readonly Described[]
  /** The rooms already asked to join (knock). */
  knocked?: readonly string[]
  /** Other rooms of the list. */
  listed?: readonly Room[]
  here?: Partial<Room>
  prepare?: (
    repository: InMemoryChatRepository,
    rooms: InMemoryRoomManagement
  ) => void
  /** Text of further messages rendered in the same page. */
  alsoText?: string
  /** Where the events of the reader's actions go. */
  analytics?: InMemoryAnalytics
}

function renderMessage(
  text: string,
  seed: Seed = {}
): { rooms: InMemoryRoomManagement; asked: jest.SpyInstance } {
  const message = aMessage({ id: '$m', senderName: 'Alice', text })
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: HERE, name: 'Here', ...seed.here }),
      ...(seed.listed ?? [])
    ],
    messages: { [HERE]: [message] }
  })
  repository.media.set(PICTURE, {
    data: new Uint8Array([137, 80, 78, 71]),
    mimeType: 'image/png'
  })
  const rooms = new InMemoryRoomManagement()
  rooms.publicRooms = (seed.described ?? [club()]) as PublicRoom[]
  rooms.knocked.push(...(seed.knocked ?? []))
  seed.prepare?.(repository, rooms)
  const asked = jest.spyOn(rooms, 'fetchRoomPreview')
  const also: Message | null = seed.alsoText
    ? aMessage({ id: '$n', senderName: 'Alice', text: seed.alsoText })
    : null
  renderInChatApp(
    <I18nProvider lang="en">
      <MessageItem
        roomId={HERE}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />
      {also ? (
        <MessageItem
          roomId={HERE}
          message={also}
          isFirstOfGroup
          isLastOfGroup
        />
      ) : null}
      <ToastHost />
    </I18nProvider>,
    repository,
    rooms,
    {},
    seed.analytics ? { analytics: seed.analytics } : {}
  )
  return { rooms, asked }
}

const card = (): Promise<HTMLElement> => screen.findByTestId('room-link-card')
const action = (): HTMLElement => screen.getByTestId('room-link-card-action')
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })
const bare = (href: string): HTMLElement | null =>
  screen.queryByRole('link', { name: href })

beforeEach(() => {
  stubMediaBrowser()
  mockNavigate.mockReset()
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe('a link to a room in a message: the card', () => {
  it.each([
    ['of Twake Chat', CLUB_LINK],
    ['of matrix.to by id', CLUB_MATRIX_TO],
    ['of matrix.to by address', CLUB_ALIAS_MATRIX_TO]
  ])(
    'shows the room as a card: name, kind and members, topic, picture, for a link %s',
    async (_kind, href) => {
      renderMessage(href)

      const shown = within(await card())
      expect(await shown.findByText('Club')).toBeTruthy()
      expect(shown.getByText(/Channel\s*·\s*12 members/)).toBeTruthy()
      expect(shown.getByText(TOPIC)).toBeTruthy()
      expect(shown.queryByTestId('room-link-card-mark')).toBeNull()
      await settle()
      expect(
        screen
          .getByTestId('room-link-card')
          .querySelector('img[src="blob:image/png"]')
      ).not.toBeNull()
    }
  )

  it.each([
    ['a space', { kind: 'space' as const }, /Space\s*·\s*12 members/],
    [
      'a Broadcast',
      { kind: 'broadcast' as const },
      /Broadcast\s*·\s*12 members/
    ]
  ])('tells the kind of %s', async (_label, overrides, expected) => {
    renderMessage(CLUB_LINK, { described: [club(overrides)] })

    expect(await within(await card()).findByText(expected)).toBeTruthy()
  })

  it('says « 1 member » for a room of one', async () => {
    renderMessage(CLUB_LINK, { described: [club({ memberCount: 1 })] })

    expect(await within(await card()).findByText(/·\s*1 member$/)).toBeTruthy()
  })

  it('cuts the topic at two lines', async () => {
    renderMessage(CLUB_LINK, {
      described: [club({ topic: 'topic '.repeat(120) })]
    })
    await card()

    expect(
      getComputedStyle(
        await screen.findByTestId('room-link-card-topic')
      ).getPropertyValue('-webkit-line-clamp')
    ).toBe('2')
  })

  it.each([
    ['alone', CLUB_LINK],
    ['between blank lines and spaces', `\n  ${CLUB_LINK} \n`]
  ])(
    'replaces the link by the card when the message is only the link, %s',
    async (_case, text) => {
      renderMessage(text)
      await card()

      expect(bare(CLUB_LINK)).toBeNull()
      expect(screen.queryByText(/\/rooms\//)).toBeNull()
    }
  )

  it('keeps the text and its link, the card under them, when the message says more', async () => {
    renderMessage(`come to ${CLUB_LINK} on Friday`)

    const shown = await card()
    const text = screen.getByText(/come to/)
    expect(screen.getByText(/on Friday/)).toBeTruthy()
    expect(bare(CLUB_LINK)).not.toBeNull()
    expect(
      text.compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('shows one card, of the first link to a room', async () => {
    const other = '!other:other.org'
    renderMessage(`${CLUB_LINK} and ${linkOf(other)}`, {
      described: [club(), club({ roomId: other, alias: null, name: 'Other' })]
    })
    await card()
    await settle()

    expect(screen.getAllByTestId('room-link-card')).toHaveLength(1)
    expect(screen.queryByText('Other')).toBeNull()
  })

  it('shows no web preview when the message links a room: the room card wins', async () => {
    renderMessage(`${WEB} and ${CLUB_LINK}`, {
      prepare: repository => {
        repository.linkPreviews.set(WEB, {
          title: 'A page',
          description: null,
          siteName: null,
          imageMxc: null,
          imageWidth: null,
          imageHeight: null
        })
      }
    })
    await card()
    await settle()

    expect(screen.queryByTestId('link-preview')).toBeNull()
    expect(screen.queryByText('A page')).toBeNull()
  })

  it('leaves a link to a message to the card of that message, which wins', async () => {
    const eventLink = messageLink(window.location.origin, CLUB, '$e')
    const { asked } = renderMessage(`${linkOf(SECRET)} ${eventLink}`, {})
    await settle()

    expect(screen.queryByTestId('room-link-card')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('draws no card, nor asks anything, for a message with no link to a room', async () => {
    const { asked } = renderMessage('hello, and https://example.org/page too')
    await settle()

    expect(screen.queryByTestId('room-link-card')).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it('asks the summary once for the page, whatever the number of bubbles that link the room', async () => {
    const { asked } = renderMessage(CLUB_LINK, {
      alsoText: `again ${CLUB_LINK}`
    })
    await screen.findAllByTestId('room-link-card')
    await settle()

    expect(screen.getAllByTestId('room-link-card')).toHaveLength(2)
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('opens the link screen on a click on the card outside its button, as the link does', async () => {
    renderMessage(`see ${CLUB_LINK}`)
    const shown = await card()

    fireEvent.click(await within(shown).findByText('Club'))

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith(CLUB_TARGET)
  })

  it('is not a button holding a button, and its button carries its visible name', async () => {
    renderMessage(CLUB_LINK)
    const shown = await card()
    await within(shown).findByRole('button', { name: 'Join' })

    for (const button of within(shown).getAllByRole('button')) {
      expect(button.querySelector('button, [role="button"], a')).toBeNull()
    }
    expect(action().textContent).toBe('Join')
  })
})

describe('a link to a room of the room list', () => {
  const known = aRoom({
    id: KNOWN,
    name: 'Design',
    isSpace: true,
    avatarUrl: PICTURE
  })
  const knownLink = linkOf(KNOWN, [])

  it('offers « Open » from the room list, and asks the server for nothing', async () => {
    const { asked } = renderMessage(knownLink, { listed: [known] })

    const shown = within(await card())
    expect(await shown.findByText('Design')).toBeTruthy()
    expect(shown.getByText(/Space/)).toBeTruthy()
    expect(shown.getByRole('button', { name: 'Open' })).toBeTruthy()
    await settle()
    expect(asked).not.toHaveBeenCalled()
  })

  it('opens the room on « Open »', async () => {
    renderMessage(knownLink, { listed: [known] })
    await card()

    fireEvent.click(await screen.findByRole('button', { name: 'Open' }))

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining(`/rooms/${encodeURIComponent(KNOWN)}`)
    )
  })

  it('knows a room of the list by its address too', async () => {
    const { asked } = renderMessage(
      `https://matrix.to/#/${encodeURIComponent('#design:twake.test')}`,
      { listed: [{ ...known, alias: '#design:twake.test' }] }
    )

    expect(
      await within(await card()).findByRole('button', { name: 'Open' })
    ).toBeTruthy()
    await settle()
    expect(asked).not.toHaveBeenCalled()
  })

  it('shows a Broadcast of the list as a Broadcast', async () => {
    renderMessage(knownLink, {
      listed: [{ ...known, isSpace: false, isPage: true }]
    })

    expect(await within(await card()).findByText(/Broadcast/)).toBeTruthy()
  })

  it('shows a room of the list that only moderators post in as a Broadcast', async () => {
    renderMessage(knownLink, {
      listed: [{ ...known, isSpace: false, kind: 'broadcast' }]
    })

    expect(await within(await card()).findByText(/Broadcast/)).toBeTruthy()
  })

  it('shows a plain room of the list as a Channel', async () => {
    renderMessage(knownLink, { listed: [{ ...known, isSpace: false }] })

    expect(await within(await card()).findByText(/Channel/)).toBeTruthy()
  })

  it('draws no card while the room list is not read, so no « Private room » flashes', async () => {
    renderMessage(knownLink, { listed: [known] })

    expect(screen.queryByTestId('room-link-card')).toBeNull()
    expect(await within(await card()).findByText('Design')).toBeTruthy()
  })

  it('tells a click on the card from a click on its button', async () => {
    const analytics = new InMemoryAnalytics()
    renderMessage(knownLink, { listed: [known], analytics })
    const shown = await card()

    fireEvent.click(await within(shown).findByText('Design'))
    fireEvent.click(within(shown).getByRole('button', { name: 'Open' }))

    expect(analytics.events).toEqual([
      expect.objectContaining({
        name: 'room_link_card_opened',
        roomId: KNOWN,
        isButton: false
      }),
      expect.objectContaining({
        name: 'room_link_card_opened',
        roomId: KNOWN,
        isButton: true
      })
    ])
  })
})

describe('a link to a room the reader is not in', () => {
  it('joins an open room through the servers of the link, then opens it', async () => {
    const { rooms } = renderMessage(CLUB_LINK)
    await card()

    fireEvent.click(await screen.findByRole('button', { name: 'Join' }))

    await screen.findByTestId('room-link-card')
    await settle()
    expect(rooms.joined).toEqual([CLUB])
    expect(rooms.joinedVia).toEqual([via])
    expect(screen.queryByRole('button', { name: 'Request sent' })).toBeNull()
    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining(`/rooms/${encodeURIComponent(CLUB)}`)
    )
  })

  it('asks to join a room on request, then says « Request sent », disabled', async () => {
    const { rooms } = renderMessage(CLUB_LINK, {
      described: [club({ access: 'approval' })]
    })
    await card()

    fireEvent.click(await screen.findByRole('button', { name: 'Ask' }))

    const sent = await screen.findByRole('button', { name: 'Request sent' })
    expect((sent as HTMLButtonElement).disabled).toBe(true)
    expect(rooms.knocked).toEqual([CLUB])
    expect(rooms.joined).toEqual([])
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('says « Request sent », disabled, when the reader asked before', async () => {
    const { rooms } = renderMessage(CLUB_LINK, {
      described: [club({ access: 'approval' })],
      knocked: [CLUB]
    })
    await card()

    const sent = await screen.findByRole('button', { name: 'Request sent' })
    expect((sent as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Ask' })).toBeNull()
    expect(rooms.knocked).toEqual([CLUB])
  })

  it('shows a neutral « Private room », with no button, when the server describes nothing', async () => {
    renderMessage(linkOf(SECRET))

    const shown = within(await card())
    expect(await shown.findByText('Private room')).toBeTruthy()
    expect(shown.getByRole('button', { name: 'Open the link' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Open the room/ })).toBeNull()
    expect(
      shown.queryByRole('button', { name: /^(Join|Ask|Open|View)$/ })
    ).toBeNull()
    expect(screen.queryByTestId('room-link-card-action')).toBeNull()
  })

  it('shows « Private room » with a neutral mark, not initials, and says what to do', async () => {
    renderMessage(linkOf(SECRET))

    const shown = within(await card())
    await shown.findByText('Private room')
    expect(shown.getByText('Ask a member to invite you')).toBeTruthy()
    const mark = shown.getByTestId('room-link-card-mark')
    expect(mark.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(shown.queryByText('PR')).toBeNull()
  })

  it('tells a failed join by a toast, and keeps the button', async () => {
    const { rooms } = renderMessage(CLUB_LINK, {
      prepare: (_repository, management) => {
        management.failWith('forbidden')
      }
    })
    await card()

    fireEvent.click(await screen.findByRole('button', { name: 'Join' }))

    expect(
      await screen.findByText(/could not be joined|cannot join it/)
    ).toBeTruthy()
    expect(rooms.joined).toEqual([])
    expect(mockNavigate).not.toHaveBeenCalled()
    // An error toast stays until closed
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
    const again = screen.getByRole('button', { name: 'Join' })
    expect((again as HTMLButtonElement).disabled).toBe(false)
  })

  it('tells a failed request to join by a toast, and keeps « Ask »', async () => {
    renderMessage(CLUB_LINK, {
      described: [club({ access: 'approval' })],
      prepare: (_repository, management) => {
        management.failWith('request_failed')
      }
    })
    await card()

    fireEvent.click(await screen.findByRole('button', { name: 'Ask' }))

    expect(
      await screen.findByText(/could not be joined|cannot join it/)
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Request sent' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ask' })).toBeTruthy()
  })
})

describe('a link to a room, read in an encrypted room (D211)', () => {
  it('shows a room of the list as any card, from the list', async () => {
    const { asked } = renderMessage(linkOf(KNOWN, []), {
      here: { isEncrypted: true },
      listed: [aRoom({ id: KNOWN, name: 'Design' })]
    })

    const shown = within(await card())
    expect(await shown.findByText('Design')).toBeTruthy()
    expect(shown.getByRole('button', { name: 'Open' })).toBeTruthy()
    await settle()
    expect(asked).not.toHaveBeenCalled()
  })

  it('shows a neutral « Room link » with « View » for an unknown room, and asks nothing', async () => {
    const { asked } = renderMessage(CLUB_LINK, {
      here: { isEncrypted: true }
    })

    const shown = within(await card())
    expect(await shown.findByText('Room link')).toBeTruthy()
    expect(shown.getByRole('button', { name: 'Open the link' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Open the room/ })).toBeNull()
    expect(shown.getByRole('button', { name: 'View' })).toBeTruthy()
    expect(screen.queryByText('Club')).toBeNull()
    await settle()
    expect(asked).not.toHaveBeenCalled()
  })

  it('shows « Room link » with a neutral mark, not initials, and says the preview is not loaded', async () => {
    renderMessage(CLUB_LINK, { here: { isEncrypted: true } })

    const shown = within(await card())
    await shown.findByText('Room link')
    expect(shown.getByText('Preview not loaded')).toBeTruthy()
    const mark = shown.getByTestId('room-link-card-mark')
    expect(mark.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(shown.queryByText('RL')).toBeNull()
  })

  it('opens the link as today on « View », and still asks nothing', async () => {
    const { asked } = renderMessage(CLUB_LINK, {
      here: { isEncrypted: true }
    })
    await card()

    fireEvent.click(await screen.findByRole('button', { name: 'View' }))

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith(CLUB_TARGET)
    await settle()
    expect(asked).not.toHaveBeenCalled()
  })

  it('opens the link as today on a click on the card', async () => {
    renderMessage(CLUB_LINK, { here: { isEncrypted: true } })
    const shown = await card()

    fireEvent.click(await within(shown).findByText('Room link'))

    expect(mockNavigate).toHaveBeenCalledWith(CLUB_TARGET)
  })
})
