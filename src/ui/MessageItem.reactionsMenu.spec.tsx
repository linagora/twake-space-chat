/** @jest-environment jsdom */
// Messenger-like reactions (2026-11-19): the « … » menu of a message with
// reactions has a « Reactions » row under « Seen » (direct room too),
// which opens on hover a row per person with their emojis at the end.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { I18n } from 'twake-i18n'

import { type Reaction } from '@/domain/message'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageToolbarFor } from './MessageItem'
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
const sender = (name: string): Reaction['senders'][number] => ({
  userId: `@${name.toLowerCase()}:t`,
  name,
  avatarUrl: null
})
const reaction = (key: string, names: string[]): Reaction => ({
  key,
  count: names.length,
  ownReactionId: null,
  senders: names.map(sender)
})

function renderToolbar(
  reactions: readonly Reaction[] | undefined,
  kind: 'discussion' | 'direct' = 'discussion'
): void {
  stubMediaBrowser()
  const actions: MessageActions = {
    onReact: jest.fn(),
    onRetry: jest.fn(),
    onDiscard: jest.fn(),
    onCopyLink: jest.fn(),
    isPinned: false,
    save: { isSaved: false, onToggle: jest.fn() }
  }
  renderInChatApp(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => ({})}
      polyglot={null}
      context={null}
    >
      <MessageToolbarFor
        roomId={ROOM}
        messageId="$m"
        actions={actions}
        reactions={reactions}
      />
    </I18n>,
    new InMemoryChatRepository({ rooms: [aRoom({ id: ROOM, kind })] })
  )
}

const openMenu = async (): Promise<void> => {
  await act(async () => {
    fireEvent.click(await screen.findByTestId('message-more'), { detail: 1 })
    await Promise.resolve()
  })
  await screen.findByRole('menu')
}

describe('the « Reactions » row of the menu of a message', () => {
  it('is there when the message has reactions, and opens one row per person on hover', async () => {
    jest.useFakeTimers()
    renderToolbar([reaction('😲', ['Alice', 'Bob']), reaction('❤️', ['Bob'])])
    await openMenu()

    const row = screen.getByTestId('message-reactions')
    expect(row.textContent).toContain('chat.reactions')
    fireEvent.mouseEnter(row)
    act(() => {
      jest.advanceTimersByTime(300)
    })

    const alice = screen.getByRole('menuitem', { name: /Alice/ })
    const bob = screen.getByRole('menuitem', { name: /Bob/ })
    expect(alice.textContent).toContain('😲')
    expect(alice.textContent).not.toContain('❤️')
    // Two emojis from one person: one row, both emojis
    expect(screen.getAllByRole('menuitem', { name: /Bob/ })).toHaveLength(1)
    expect(within(bob).getByText(/😲/)).toBeTruthy()
    expect(bob.textContent).toContain('❤️')
    jest.useRealTimers()
  })

  it('is not there without reactions', async () => {
    renderToolbar([])
    await openMenu()
    expect(screen.queryByTestId('message-reactions')).toBeNull()
  })

  it('is not there when the message has no reactions prop', async () => {
    renderToolbar(undefined)
    await openMenu()
    expect(screen.queryByTestId('message-reactions')).toBeNull()
  })

  it('is there in a direct room too', async () => {
    renderToolbar([reaction('😲', ['Alice'])], 'direct')
    await openMenu()
    expect(screen.getByTestId('message-reactions')).toBeTruthy()
  })

  it('has rows of its own test id, not the one of the « Seen » rows', async () => {
    jest.useFakeTimers()
    renderToolbar([reaction('😲', ['Alice', 'Bob']), reaction('❤️', ['Bob'])])
    await openMenu()
    fireEvent.mouseEnter(screen.getByTestId('message-reactions'))
    act(() => {
      jest.advanceTimersByTime(300)
    })
    expect(screen.getAllByTestId('message-reaction-row')).toHaveLength(2)
    expect(screen.queryByTestId('message-seen-row')).toBeNull()
    jest.useRealTimers()
  })
})
