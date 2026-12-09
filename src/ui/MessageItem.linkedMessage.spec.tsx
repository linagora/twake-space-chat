/** @jest-environment jsdom */
// Clément, 2026-11-26 (« option A »): a link to a message (« Copy message link »,
// D157, or a matrix.to link with an event) showed as a bare URL. It shows as
// a quote card of the linked message: its sender, the room, the date, its
// text, a thumbnail of its file. A click opens the message, as the link
// does. A message that is only the link shows the card in place of the link;
// in a longer text the card comes under the text. One card per message, the
// first link to a message, and then no web preview (D336). A deleted message
// says so; one the reader cannot read gives no card and the link stays,
// as while it is asked.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { messageLink } from '@/domain/permalink'
import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/' })
}))

/** The room the reader is in, and the one the linked message is in. */
const HERE = '!here:twake.test'
const DESIGN = '!design:twake.test'
const LINKED_ID = '$linked'
const LINKED_TEXT = 'The mockups are ready for review.'
const OTHER_ID = '$other'
const OTHER_TEXT = 'Shipping on Friday.'
const WEB = 'https://example.org/page'

/** As « Copy message link » writes it, for the app served where the spec runs. */
const linkTo = (eventId: string): string =>
  messageLink(window.location.origin, DESIGN, eventId)
const LINK = linkTo(LINKED_ID)
const MATRIX_TO = `https://matrix.to/#/${encodeURIComponent(DESIGN)}/${encodeURIComponent(LINKED_ID)}`
/** Where a click on the link goes today. */
const TARGET = `/rooms/${encodeURIComponent(DESIGN)}?event=${encodeURIComponent(LINKED_ID)}`

/** Bob's message of 14 March 2025 in « Design ». */
const linked = (overrides: Partial<Message> = {}): Message =>
  aMessage({
    id: LINKED_ID,
    senderId: '@bob:twake.test',
    senderName: 'Bob',
    text: LINKED_TEXT,
    sentAt: Date.UTC(2025, 2, 14, 12),
    ...overrides
  })

interface Seed {
  /** What « Design » holds; none: the reader finds no such message. */
  inDesign?: readonly Message[]
  /** The reader is in « Design »; false: a room they are not in. */
  isInDesign?: boolean
  here?: Partial<Room>
  /** Set on the repository before the screen asks anything. */
  prepare?: (repository: InMemoryChatRepository) => void
}

function renderMessage(text: string, seed: Seed = {}): void {
  const message = aMessage({ id: '$m', senderName: 'Alice', text })
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: HERE, name: 'Here', ...seed.here }),
      ...(seed.isInDesign === false
        ? []
        : [aRoom({ id: DESIGN, name: 'Design' })])
    ],
    messages: {
      [HERE]: [message],
      ...(seed.isInDesign === false
        ? {}
        : { [DESIGN]: seed.inDesign ?? [linked()] })
    }
  })
  seed.prepare?.(repository)
  renderInChatApp(
    <I18nProvider lang="en">
      <MessageItem
        roomId={HERE}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />
    </I18nProvider>,
    repository
  )
}

const card = (): Promise<HTMLElement> => screen.findByTestId('linked-message')

/** Lets what the screen asked for, if anything, come. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

const linkOf = (href: string): HTMLElement | null =>
  screen.queryByRole('link', { name: href })

beforeEach(() => {
  stubMediaBrowser()
  mockNavigate.mockReset()
})
afterEach(() => {
  jest.restoreAllMocks()
})

describe('a link to a message in a message', () => {
  it.each([
    ['of Twake Chat (« Copy message link »)', LINK],
    ['of matrix.to', MATRIX_TO]
  ])(
    'shows the linked message as a card, for a link %s',
    async (_kind, href) => {
      renderMessage(href)

      const shown = within(await card())
      expect(shown.getByText('Bob')).toBeTruthy()
      expect(shown.getByText('Design')).toBeTruthy()
      expect(shown.getByText(LINKED_TEXT)).toBeTruthy()
    }
  )

  it('shows the date of the linked message, with its year when it is not this one', async () => {
    renderMessage(LINK)

    const { textContent } = await card()
    expect(textContent).toMatch(/14/)
    expect(textContent).toMatch(/2025/)
  })

  it('is a button named after the sender and the room of the linked message', async () => {
    renderMessage(LINK)
    await card()

    const button = screen.getByRole('button', {
      name: name => name.includes('Bob') && name.includes('Design')
    })
    expect(button.getAttribute('data-testid')).toBe('linked-message')
  })

  it.each([
    ['alone', LINK],
    ['between blank lines and spaces', `\n  ${LINK} \n`]
  ])(
    'replaces the link by the card when the message is only the link, %s',
    async (_case, text) => {
      renderMessage(text)
      await card()

      expect(linkOf(LINK)).toBeNull()
      expect(screen.queryByText(/\/rooms\//)).toBeNull()
    }
  )

  it('keeps the text and its link, the card under them, when the message says more', async () => {
    renderMessage(`have a look at ${LINK} before the meeting`)

    const shown = await card()
    const text = screen.getByText(/have a look at/)
    expect(screen.getByText(/before the meeting/)).toBeTruthy()
    expect(linkOf(LINK)).not.toBeNull()
    expect(
      text.compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('shows one card, of the first link to a message', async () => {
    renderMessage(`${LINK} and ${linkTo(OTHER_ID)}`, {
      inDesign: [linked(), linked({ id: OTHER_ID, text: OTHER_TEXT })]
    })
    await card()
    await settle()

    expect(screen.getAllByTestId('linked-message')).toHaveLength(1)
    // getByTestId throws unless there is exactly one card.
    expect(
      within(screen.getByTestId('linked-message')).getByText(LINKED_TEXT)
    ).toBeTruthy()
    expect(screen.queryByText(OTHER_TEXT)).toBeNull()
  })

  it('opens the linked message on a click on the card, as a click on its link does', async () => {
    renderMessage(`see ${LINK}`)
    const shown = await card()

    fireEvent.click(shown)

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith(TARGET)
    const link = linkOf(LINK)
    if (!link) throw new Error('The link of the text is gone')
    fireEvent.click(link)
    expect(mockNavigate).toHaveBeenCalledTimes(2)
    expect(mockNavigate).toHaveBeenLastCalledWith(TARGET)
  })

  it('shows no web preview when the message links a message: its card wins (D336)', async () => {
    renderMessage(`${WEB} and ${LINK}`, {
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
    expect(linkOf(WEB)).not.toBeNull()
  })

  it('shows the card in an encrypted room too', async () => {
    renderMessage(LINK, { here: { isEncrypted: true } })

    expect(within(await card()).getByText(LINKED_TEXT)).toBeTruthy()
  })

  it.each([
    [
      'an image',
      { kind: 'image' as const, name: 'mockup.png', mimeType: 'image/png' }
    ],
    [
      'a file',
      { kind: 'file' as const, name: 'specs.pdf', mimeType: 'application/pdf' }
    ]
  ])(
    'shows a thumbnail on the card when the linked message carries %s',
    async (_kind, file) => {
      renderMessage(LINK, {
        inDesign: [
          linked({
            text: file.name,
            attachment: {
              ...file,
              size: 4,
              isEncrypted: false,
              dimensions: null,
              duration: null
            }
          })
        ],
        prepare: repository => {
          repository.attachmentContents.set(
            LINKED_ID,
            new Uint8Array([137, 80, 78, 71])
          )
        }
      })

      expect(
        await within(await card()).findByTestId('linked-message-thumbnail')
      ).toBeTruthy()
    }
  )

  it('shows no thumbnail for a linked message that is only text', async () => {
    renderMessage(LINK)
    await card()
    await settle()

    expect(screen.queryByTestId('linked-message-thumbnail')).toBeNull()
  })

  // D827: a file sent with no text left a blank in the middle of the card. It
  // says what the message is, in the word of the room list
  // (`rooms.preview.<kind>`, a voice message under `voice`).
  it.each([
    ['an image', 'image' as const, 'image/png', undefined, 'Image'],
    ['a video', 'video' as const, 'video/mp4', undefined, 'Video'],
    ['an audio file', 'audio' as const, 'audio/mpeg', undefined, 'Audio'],
    [
      'a voice message',
      'audio' as const,
      'audio/ogg',
      { waveform: [1, 2, 3] },
      'Voice message'
    ],
    ['a file', 'file' as const, 'application/pdf', undefined, 'File']
  ])(
    'says what the linked message is when it is %s with no text',
    async (_case, kind, mimeType, voice, word) => {
      renderMessage(LINK, {
        inDesign: [
          linked({
            text: '',
            attachment: {
              kind,
              name: 'upload',
              mimeType,
              size: 4,
              isEncrypted: false,
              dimensions: null,
              duration: null,
              ...(voice ? { voice } : {})
            }
          })
        ]
      })

      const shown = within(await card())
      expect(shown.getByTestId('linked-message-text').textContent).toBe(word)
    }
  )

  it('keeps the text of a linked message that carries a file and a text', async () => {
    renderMessage(LINK, {
      inDesign: [
        linked({
          attachment: {
            kind: 'image',
            name: 'mockup.png',
            mimeType: 'image/png',
            size: 4,
            isEncrypted: false,
            dimensions: null,
            duration: null
          }
        })
      ]
    })

    const shown = within(await card())
    expect(shown.getByTestId('linked-message-text').textContent).toBe(
      LINKED_TEXT
    )
  })

  it('says a deleted message is deleted, still with its sender, room and date', async () => {
    renderMessage(LINK, {
      inDesign: [linked({ text: '', notice: 'deleted' })]
    })

    const shown = await card()
    expect(within(shown).getByText('Message deleted')).toBeTruthy()
    expect(within(shown).getByText('Bob')).toBeTruthy()
    expect(within(shown).getByText('Design')).toBeTruthy()
    expect(shown.textContent).toMatch(/2025/)
  })
})

describe('a link to a message the reader cannot read', () => {
  it.each<[string, Seed]>([
    ['is in a room the reader is not in', { isInDesign: false }],
    ['is not in the room (refused or gone)', { inDesign: [] }],
    [
      'cannot be decrypted',
      { inDesign: [linked({ text: '', undecryptable: 'missing_keys' })] }
    ]
  ])('shows no card and keeps the link when it %s', async (_case, seed) => {
    renderMessage(LINK, seed)
    await settle()

    expect(screen.queryByTestId('linked-message')).toBeNull()
    expect(linkOf(LINK)).not.toBeNull()
  })

  it('shows the link and no card while the message is asked', () => {
    renderMessage(LINK)

    expect(screen.queryByTestId('linked-message')).toBeNull()
    expect(linkOf(LINK)).not.toBeNull()
  })

  it('shows no card for a link to a room, with no message', async () => {
    renderMessage(
      `${window.location.origin}/rooms/${encodeURIComponent(DESIGN)}`
    )
    await settle()

    expect(screen.queryByTestId('linked-message')).toBeNull()
  })
})
