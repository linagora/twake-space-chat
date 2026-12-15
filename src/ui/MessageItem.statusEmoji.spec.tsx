/** @jest-environment jsdom */
// Clément, 2026-12-15: the status of a person is more visible. In a group or
// a channel, the emoji their status starts with shows right after their name;
// the full status is its name. Never in a direct room (as D468).
import { screen } from '@testing-library/react'

import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithStatuses } from '@/test/renderWithStatuses'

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
const BOB = '@bob:localhost'

beforeAll(() => {
  stubMediaBrowser()
  // Without it every row is near the viewport at once
  // @ts-expect-error -- jsdom has none; the stub of the media is removed
  delete globalThis.IntersectionObserver
})

function renderAuthor(
  status: string | undefined,
  kind: 'discussion' | 'direct' = 'discussion'
): void {
  const message = aMessage({
    id: '$m',
    senderId: BOB,
    senderName: 'Bob',
    text: 'hello'
  })
  renderWithStatuses(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    status ? { [BOB]: status } : {},
    new InMemoryChatRepository({
      rooms: [
        aRoom({
          id: ROOM,
          kind,
          ...(kind === 'direct' && { directUserId: BOB })
        })
      ],
      messages: { [ROOM]: [message] }
    })
  )
}

describe('MessageItem, the emoji of the status of the author', () => {
  it('shows the emoji of the status after the name of the author in a group', async () => {
    renderAuthor('🏖️ En vacances')

    const emoji = await screen.findByTestId('author-status-emoji')

    expect(emoji.textContent).toBe('🏖️')
    expect(screen.getByText('Bob').compareDocumentPosition(emoji)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )
  })

  it('names the emoji by the full status', async () => {
    renderAuthor('🏖️ En vacances')

    await screen.findByTestId('author-status-emoji')

    expect(screen.getByLabelText('🏖️ En vacances')).toBeTruthy()
  })

  it('shows no emoji when the status has none', async () => {
    renderAuthor('En vacances')

    await screen.findByText('Bob')

    expect(screen.queryByTestId('author-status-emoji')).toBeNull()
  })

  it('shows no emoji for a person without a status', async () => {
    renderAuthor(undefined)

    await screen.findByText('Bob')

    expect(screen.queryByTestId('author-status-emoji')).toBeNull()
  })

  it('shows none in a direct room', async () => {
    renderAuthor('🏖️ En vacances', 'direct')

    await screen.findByText('hello')

    expect(screen.queryByTestId('author-status-emoji')).toBeNull()
  })
})
