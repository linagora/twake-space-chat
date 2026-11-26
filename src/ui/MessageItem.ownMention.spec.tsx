/** @jest-environment jsdom */
// Clément, 2026-11-25: in the message list, a mention of the signed-in user
// is drawn in orange / yellow, as Discord does; one of anyone else keeps the
// blue pill. `renderInChatApp` signs in as @a:localhost.
import { screen } from '@testing-library/react'

import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const ME = '@a:localhost'
const BOB = '@bob:localhost'

const link = (userId: string, text: string): string =>
  `<a href="https://matrix.to/#/${userId}">${text}</a>`

beforeAll(() => {
  stubMediaBrowser()
})

const renderMention = (isOwn: boolean): void => {
  const message = aMessage({
    id: '$m',
    isOwn,
    senderId: isOwn ? ME : '@carol:localhost',
    text: 'me and bob',
    html: `${link(ME, 'me')} and ${link(BOB, 'bob')}`
  })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
}

const colourOf = (name: string): string =>
  getComputedStyle(screen.getByRole('link', { name })).color

describe('MessageItem, a mention of the reader', () => {
  it('draws a mention of the signed-in user apart from one of another person', () => {
    renderMention(false)

    expect(
      screen.getByRole('link', { name: 'me' }).hasAttribute('data-mention')
    ).toBe(true)
    expect(colourOf('me')).not.toBe(colourOf('bob'))
  })

  it('draws it apart in an own message too', () => {
    renderMention(true)

    expect(colourOf('me')).not.toBe(colourOf('bob'))
  })
})
