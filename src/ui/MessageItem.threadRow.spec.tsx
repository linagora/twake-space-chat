/** @jest-environment jsdom */
// Need (Clément, 2026-11-25, Figma « voici le design exact »): under a root
// message, its thread is one row at the very bottom of the bubble, under the
// time: the avatars of the people who replied (3 at most, 24 px, most recent
// replier first), the thread icon and « N comments » (« N commentaires » in
// French). The last reply (author: text · age) is no longer shown. Unread
// stays said; the whole row is one button that opens the thread.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type ThreadSummary } from '@/domain/thread'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!r'
const ANA_PICTURE = 'mxc://t/ana'
const replier = (
  name: string,
  avatarUrl: string | null = null
): ThreadSummary['repliers'][number] => ({
  userId: `@${name.toLowerCase()}:t`,
  name,
  avatarUrl
})

beforeEach(() => {
  // jsdom has no matchMedia, nor blob URLs
  stubMediaBrowser()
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

function renderRoot(
  thread: Partial<ThreadSummary>,
  lang: SupportedLanguage = 'en'
): jest.Mock {
  const onOpenThread = jest.fn()
  const message = aMessage({
    id: '$m',
    text: 'Plan of the week',
    sentAt: 1,
    thread: aThread({ threadId: '$m', ...thread })
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  repository.media.set(ANA_PICTURE, {
    data: new Uint8Array([137, 80, 78, 71]),
    mimeType: 'image/png'
  })
  renderInChatApp(
    <I18nProvider lang={lang}>
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
        actions={actions()}
        onOpenThread={onOpenThread}
      />
    </I18nProvider>,
    repository
  )
  return onOpenThread
}

const card = (): HTMLElement => screen.getByTestId('thread-card')

describe('MessageItem, the row of the thread of a root message', () => {
  it('says « 1 comment » for one reply', async () => {
    renderRoot({ replyCount: 1 })

    expect(
      await screen.findByRole('button', { name: /^1 comment\b/ })
    ).toBeTruthy()
  })

  it('says « 3 comments » for three replies', async () => {
    renderRoot({ replyCount: 3 })

    expect(
      await screen.findByRole('button', { name: /^3 comments\b/ })
    ).toBeTruthy()
  })

  it('says « 3 commentaires » in French', async () => {
    renderRoot({ replyCount: 3 }, 'fr')

    expect(
      await screen.findByRole('button', { name: /^3 commentaires\b/ })
    ).toBeTruthy()
  })

  it('says « 1 commentaire » in French for one reply', async () => {
    renderRoot({ replyCount: 1 }, 'fr')

    expect(
      await screen.findByRole('button', { name: /^1 commentaire\b/ })
    ).toBeTruthy()
  })

  it('opens the thread of the message on a press on the row', async () => {
    const onOpenThread = renderRoot({ replyCount: 3 })

    fireEvent.click(await screen.findByRole('button', { name: /3 comments/ }))

    expect(onOpenThread).toHaveBeenCalledTimes(1)
    expect(onOpenThread).toHaveBeenCalledWith('$m')
  })

  it('no longer shows the last reply, its author nor its age', async () => {
    renderRoot({
      replyCount: 1,
      lastReply: {
        senderId: '@marie:t',
        senderName: 'Marie',
        text: 'See you Friday',
        sentAt: 1
      },
      repliers: [replier('Marie')]
    })

    await screen.findByRole('button', { name: /1 comment/ })
    expect(card().textContent).not.toContain('See you Friday')
    expect(card().textContent).not.toContain('Marie')
  })

  it('shows the avatars of three people at most, the most recent replier first', async () => {
    renderRoot({
      replyCount: 6,
      repliers: [
        replier('Ana', ANA_PICTURE),
        replier('Ben'),
        replier('Cid'),
        replier('Dan')
      ]
    })

    await screen.findByRole('button', { name: /6 comments/ })
    const avatars = within(card()).getAllByTestId('thread-replier')
    expect(avatars).toHaveLength(3)
    // Ana, the most recent, first, with her picture
    await waitFor(() => {
      expect(avatars[0]?.querySelector('img')?.getAttribute('src')).toBe(
        'blob:image/png'
      )
    })
    expect(avatars[1]?.querySelector('img')).toBeNull()
  })

  it('draws each avatar at 24 px', async () => {
    renderRoot({ replyCount: 2, repliers: [replier('Ben'), replier('Cid')] })

    await screen.findByRole('button', { name: /2 comments/ })
    for (const avatar of within(card()).getAllByTestId('thread-replier')) {
      const disc = avatar.firstElementChild
      if (!disc) throw new Error('no avatar in its place')
      expect(getComputedStyle(disc).width).toBe('24px')
      expect(getComputedStyle(disc).height).toBe('24px')
    }
  })

  it('keeps the name of the row to its count: the people are decoration', async () => {
    renderRoot({ replyCount: 2, repliers: [replier('Ben'), replier('Cid')] })

    expect(
      await screen.findByRole('button', { name: '2 comments' })
    ).toBeTruthy()
  })

  it('says how many replies are unread', async () => {
    renderRoot({
      replyCount: 3,
      unread: { unreadCount: 2, mentionCount: 0 }
    })

    expect(
      await screen.findByRole('button', {
        name: /3 comments.*2 unread messages/
      })
    ).toBeTruthy()
  })

  it('sits at the very bottom of the bubble, after the time', async () => {
    renderRoot({ replyCount: 3 })

    await screen.findByRole('button', { name: /3 comments/ })
    const bubble = screen.getByTestId('message-bubble')
    expect(bubble.contains(card())).toBe(true)
    const time = within(bubble).getByText(/^\d{1,2}:\d{2}(\s?[AP]M)?$/)
    expect(
      time.compareDocumentPosition(card()) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })
})
