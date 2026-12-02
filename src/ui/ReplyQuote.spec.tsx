/** @jest-environment jsdom */
// Reply design B (D834), made smaller by Clément, 2026-12-02: above a reply, a
// ghost outside the bubble shows the arrow, the quoted author in bold, then
// the quoted text, and no caption (the name shows again: Clément, 2026-12-02,
// reverses that part of D861). « Reply to {name} » stays for screen readers, before the quoted
// text. A click on the arrow or the text goes to the quoted message (D138).
// Albums, deleted and unloaded quotes keep the same layout, in every language.
import { fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type Attachment } from '@/domain/attachment'
import { type Message, type QuotedMessage } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import {
  ARROW,
  arrowOf,
  ghostOf,
  hiddenWords,
  nameOf,
  shownWords
} from '@/test/replyQuote'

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

/**
 * The ghost shows the arrow, the author when known, then the quoted text,
 * nothing else; the caption is said before the text, never shown; all of it
 * stands before the bubble.
 */
function expectReplyAbove(quoted: string, caption = 'Reply to Bob'): void {
  const shown = caption === 'Reply' ? '' : 'Bob '
  expect(shownWords(quote())).toBe(`${ARROW} ${shown}${quoted}`)
  expect(shownWords(ghostOf(quote()))).toBe(`${ARROW} ${shown}${quoted}`)
  expect(hiddenWords(quote())).toBe(caption)
  expect(arrowOf(quote()).closest('[aria-hidden="true"]')).not.toBeNull()
  const said = quote().textContent
  expect(said.indexOf('Reply')).toBeLessThan(said.indexOf(quoted))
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
  it('shows the arrow, the quoted author and the quoted text above its bubble', () => {
    renderMessage(aQuote())

    expectReplyAbove(QUOTED)
    expect(within(bubble()).getByText('Alice')).toBeTruthy()
    expect(within(bubble()).getByText(ANSWER)).toBeTruthy()
  })

  it('shows the author once drawn, set apart, and once said', () => {
    renderMessage(aQuote({ senderName: 'bob' }))

    const name = nameOf(quote(), 'bob')
    expect(name.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(name.closest('.capitalised-name')).not.toBeNull()
    expect(hiddenWords(quote())).toBe('Reply to bob')
  })

  it('is named « Reply to {name} », then the quoted text, with no arrow', () => {
    renderMessage(aQuote())

    expect(
      screen.getByRole('button', {
        name: /^Reply to\s+Bob\s*Who brings the cake\?$/
      })
    ).toBe(quote())
  })

  it.each([
    ['arrow', ARROW],
    ['quoted text', QUOTED]
  ])('goes to the quoted message on a click on its %s', (_, part) => {
    renderMessage(aQuote())

    const button = screen.getByRole('button', { name: CAPTION })
    expect(button).toBe(quote())

    // The deepest element that says it, as a pointer would hit it
    const hit = [ghostOf(button), ...ghostOf(button).querySelectorAll('*')]
      .filter(node => node.textContent.includes(part))
      .at(-1)
    if (!hit) throw new Error(`The ghost does not show « ${part} »`)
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

    expectReplyAbove('Message not loaded')
  })

  it('to a sender with no name known draws no name and says « Reply » alone, unseen', () => {
    renderMessage(aQuote({ senderName: '' }))

    expectReplyAbove(QUOTED, 'Reply')
  })

  it.each<SupportedLanguage>(['fr', 'de', 'es', 'it', 'ru', 'vi'])(
    'says whom it answers in « %s », not in English, and shows no caption',
    async lang => {
      renderMessage(aQuote(), lang)

      const block = await screen.findByTestId('message-quote')
      expect(shownWords(block)).toBe(`${ARROW} Bob ${QUOTED}`)
      const caption = hiddenWords(block)
      expect(caption).toContain('Bob')
      // Words around the name: the name alone is no caption
      expect(caption.replace('Bob', '')).toMatch(/\p{L}{2,}/u)
      expect(caption).not.toMatch(/Reply to|%\{|chat\./)
      expect(bubble().contains(block)).toBe(false)
    }
  )
})

describe('an album that answers a message', () => {
  it('shows the arrow, the quoted author and the quoted text above its bubble', () => {
    renderAlbum(aQuote())

    expectReplyAbove(QUOTED)
    expect(screen.getAllByTestId('message-quote')).toHaveLength(1)
    expect(within(bubble()).getByText('Alice')).toBeTruthy()
  })

  it('with no name known says « Reply » alone, unseen', () => {
    renderAlbum(aQuote({ senderName: '' }))

    expectReplyAbove(QUOTED, 'Reply')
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
