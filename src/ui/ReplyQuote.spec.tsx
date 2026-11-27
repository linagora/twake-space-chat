/** @jest-environment jsdom */
// Reply design B, asked by Clément, 2026-11-27: above a reply stands the
// caption « Reply to {name} », then the quoted text, both outside the bubble
// of the message. A click on either still goes to the quoted message (D138).
// Albums, deleted and unloaded quotes keep the same layout, in every language.
import { fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type Attachment } from '@/domain/attachment'
import { type Message, type QuotedMessage } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'

const mockSetParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetParams],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))

const ROOM = '!r'
const QUOTED = 'Who brings the cake?'
const ANSWER = 'Count me in'
const CAPTION = /Reply to\s+Bob/
/** The arrow (with its text presentation selector), then « Reply », no more. */
const ALONE = /^\u21A9\uFE0E?\s*Reply$/

const aQuote = (overrides: Partial<QuotedMessage> = {}): QuotedMessage => ({
  messageId: '$cake',
  senderName: 'Bob',
  text: QUOTED,
  ...overrides
})

const aReply = (replyTo: QuotedMessage | null): Message =>
  aMessage({
    id: '$m',
    senderName: 'Alice',
    text: ANSWER,
    sentAt: Date.UTC(2025, 2, 14, 10, 31),
    replyTo
  })

function renderMessage(
  replyTo: QuotedMessage | null,
  lang: SupportedLanguage = 'en'
): void {
  const message = aReply(replyTo)
  renderInChatApp(
    <I18nProvider lang={lang}>
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />
    </I18nProvider>,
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

function renderAlbum(replyTo: QuotedMessage): void {
  stubMediaBrowser()
  const messages = [1, 2].map(index =>
    aMessage({
      id: `$i${String(index)}`,
      senderName: 'Alice',
      text: '',
      attachment: { ...photo, name: `photo-${String(index)}.png` },
      sentAt: index,
      replyTo: index === 1 ? replyTo : null
    })
  )
  renderInChatApp(
    <I18nProvider lang="en">
      <ImageAlbum
        roomId={ROOM}
        messages={messages}
        isFirstOfGroup
        isLastOfGroup
        actionsFor={() => undefined}
      />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

const bubble = (): HTMLElement => screen.getByTestId('message-bubble')
const quote = (): HTMLElement => screen.getByTestId('message-quote')

/** The caption then the quoted text, in one block before the bubble. */
function expectReplyAbove(quoted: string): void {
  const said = quote().textContent
  expect(said).toMatch(CAPTION)
  expect(said).toContain(quoted)
  expect(said.search(CAPTION)).toBeLessThan(said.indexOf(quoted))
  expect(bubble().contains(quote())).toBe(false)
  expect(
    quote().compareDocumentPosition(bubble()) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  expect(bubble().textContent).not.toContain(quoted)
  expect(bubble().textContent).not.toMatch(/Reply to/)
}

beforeEach(() => {
  mockSetParams.mockClear()
})

describe('a reply', () => {
  it('shows « Reply to {name} » and the quoted text above its bubble', () => {
    renderMessage(aQuote())

    expectReplyAbove(QUOTED)
    expect(within(bubble()).getByText('Alice')).toBeTruthy()
    expect(within(bubble()).getByText(ANSWER)).toBeTruthy()
  })

  it.each([
    ['caption', CAPTION],
    ['quoted text', QUOTED]
  ])('goes to the quoted message on a click on its %s', (_, part) => {
    renderMessage(aQuote())

    const button = screen.getByRole('button', { name: CAPTION })
    expect(button).toBe(quote())
    expect(button.textContent).toContain(QUOTED)

    // The deepest element that says it, as a pointer would hit it
    const says = (node: Element): boolean =>
      typeof part === 'string'
        ? node.textContent.includes(part)
        : part.test(node.textContent)
    const hit = [...button.querySelectorAll('*')].filter(says).at(-1) ?? button
    fireEvent.click(hit)

    expect(mockSetParams).toHaveBeenCalledTimes(1)
    const [update] = mockSetParams.mock.lastCall as [
      (params: URLSearchParams) => URLSearchParams
    ]
    expect(update(new URLSearchParams()).get('event')).toBe('$cake')
  })

  it('to a deleted message says so above its bubble', () => {
    renderMessage(aQuote({ text: '', isDeleted: true }))

    expectReplyAbove('Message deleted')
  })

  it('to a message not loaded says so above its bubble', () => {
    renderMessage(aQuote({ text: '' }))

    expect(quote().textContent).toContain('Message not loaded')
    expect(bubble().contains(quote())).toBe(false)
    expect(bubble().textContent).not.toContain('Message not loaded')
  })

  it('to a sender with no name known is captioned « Reply » alone', () => {
    renderMessage(aQuote({ senderName: '' }))

    expect(within(quote()).getByText(/Reply/).textContent.trim()).toMatch(ALONE)
  })

  it.each<SupportedLanguage>(['fr', 'de', 'es', 'it', 'ru', 'vi'])(
    'captions what it answers in « %s », not in English',
    async lang => {
      renderMessage(aQuote(), lang)

      const block = await screen.findByTestId('message-quote')
      const caption = block.textContent.replace(QUOTED, '').trim()
      expect(caption).toContain('Bob')
      // Words around the name: the name alone is no caption
      expect(caption.replace('Bob', '')).toMatch(/\p{L}{2,}/u)
      expect(caption).not.toMatch(/Reply to|%\{|chat\./)
      expect(bubble().contains(block)).toBe(false)
    }
  )
})

describe('an album that answers a message', () => {
  it('shows « Reply to {name} » and the quoted text above its bubble', () => {
    renderAlbum(aQuote())

    expectReplyAbove(QUOTED)
    expect(screen.getAllByTestId('message-quote')).toHaveLength(1)
    expect(within(bubble()).getByText('Alice')).toBeTruthy()
  })

  it('with no name known is captioned « Reply » alone', () => {
    renderAlbum(aQuote({ senderName: '' }))

    expect(within(quote()).getByText(/Reply/).textContent.trim()).toMatch(ALONE)
  })
})

describe('a message that answers nothing', () => {
  it('shows no quote and no caption', () => {
    renderMessage(null)

    expect(screen.queryByTestId('message-quote')).toBeNull()
    expect(screen.queryByText(/Reply to/)).toBeNull()
    expect(within(bubble()).getByText('Alice')).toBeTruthy()
    expect(within(bubble()).getByText(ANSWER)).toBeTruthy()
  })
})
