/** @jest-environment jsdom */
// Clément, 2026-11-19: a forwarded message arrived as if the forwarder had
// written it. Its bubble says « Forwarded message » (chat.forwardedMessage);
// forwarded images that join again as one album (D730) say it once. `t`
// answers its key.
import { screen, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const MARK = 'message-forwarded-mark'

const repositoryOf = (messages: Message[]): InMemoryChatRepository =>
  new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: messages }
  })

function renderMessage(overrides: Partial<Message>): void {
  const message = aMessage({ id: '$m', text: 'the news', ...overrides })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    repositoryOf([message])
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

function renderAlbum(overrides: Partial<Message>): void {
  stubMediaBrowser()
  const messages = [1, 2, 3].map(index =>
    aMessage({
      id: `$i${String(index)}`,
      text: '',
      attachment: { ...photo, name: `photo-${String(index)}.png` },
      sentAt: index,
      ...overrides
    })
  )
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => undefined}
    />,
    repositoryOf(messages)
  )
}

describe('a forwarded message in the conversation', () => {
  it.each([
    ['received', false],
    ['sent by the user', true]
  ])('a forwarded message %s says it is forwarded', (_whose, isOwn) => {
    renderMessage({ isForwarded: true, isOwn })

    expect(screen.getByText('chat.forwardedMessage')).toBeTruthy()
    expect(screen.getByTestId(MARK).textContent).toBe('chat.forwardedMessage')
    expect(screen.getByText('the news')).toBeTruthy()
  })

  it('a forwarded message edited since keeps saying it is forwarded', () => {
    renderMessage({ isForwarded: true, isEdited: true })

    expect(screen.getByTestId(MARK).textContent).toBe('chat.forwardedMessage')
  })

  it('a message somebody wrote says nothing of a forward', () => {
    renderMessage({})

    expect(screen.getByText('the news')).toBeTruthy()
    expect(screen.queryByTestId(MARK)).toBe(null)
  })

  it('a screen reader hears a message is forwarded after its author, before its text', () => {
    renderMessage({ isForwarded: true, senderName: 'Alice' })

    expect(
      screen.getByRole('article', {
        name: /^Alice, chat\.forwardedMessage, the news, /
      })
    ).toBeTruthy()
  })

  it('a screen reader hears nothing of a forward on a message somebody wrote', () => {
    renderMessage({ senderName: 'Alice' })

    const bubble = screen.getByRole('article', { name: /^Alice, the news, / })
    expect(bubble.getAttribute('aria-label')).not.toContain(
      'chat.forwardedMessage'
    )
  })

  it('a forwarded album says it once, on the album, not on each image', () => {
    renderAlbum({ isForwarded: true })

    expect(screen.getAllByTestId('album-tile')).toHaveLength(3)
    expect(screen.getAllByTestId(MARK)).toHaveLength(1)
    expect(
      within(screen.getByTestId('image-album')).getByTestId(MARK).textContent
    ).toBe('chat.forwardedMessage')
    for (const tile of screen.getAllByTestId('album-tile')) {
      expect(within(tile).queryByTestId(MARK)).toBe(null)
    }
  })

  it('an album somebody sent says nothing of a forward', () => {
    renderAlbum({})

    expect(screen.getAllByTestId('album-tile')).toHaveLength(3)
    expect(screen.queryByTestId(MARK)).toBe(null)
  })
})
