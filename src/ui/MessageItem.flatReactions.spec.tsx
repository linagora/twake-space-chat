/** @jest-environment jsdom */
// Figma « left alignment » (Clément, 2026-12-09), « All on the left » only:
// a message with reactions has, after its pills, a button « Add a reaction »
// that opens the emoji picker of the message; picking an emoji reacts. A
// reaction of one person shows « 😊 1 ». Bubbles: neither (the number only
// from two people, no button).
import { fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { saveDisplayPreferences } from './displayPreferences'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
// The chunk of the picker loads on idle: a stand-in with one emoji to pick
jest.mock('./lazyPanels', () => ({
  ...jest.requireActual<object>('./lazyPanels'),
  EmojiPickerPanel: ({ onPick }: { onPick: (emoji: string) => void }) => (
    <button
      type="button"
      onClick={() => {
        onPick('🎉')
      }}
    >
      Pick 🎉
    </button>
  )
}))

const ROOM = '!r'

function renderMessage(
  isAllLeft: boolean,
  overrides: Partial<Message> = {}
): jest.Mock {
  stubMediaBrowser()
  saveDisplayPreferences({ bubbleAlign: isAllLeft ? 'left' : 'own-right' })
  const onReact = jest.fn()
  const actions: MessageActions = {
    onReact,
    onReply: jest.fn(),
    onCopyLink: jest.fn(),
    onRetry: jest.fn(),
    onDiscard: jest.fn(),
    isPinned: false,
    save: { isSaved: false, onToggle: jest.fn() }
  }
  const message = aMessage({
    id: '$m',
    text: 'Count me in',
    reactions: [
      {
        key: '😊',
        count: 1,
        ownReactionId: null,
        senders: [{ userId: '@bob:t', name: 'Bob', avatarUrl: null }]
      }
    ],
    ...overrides
  })
  renderInChatApp(
    <I18nProvider lang="en">
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
        actions={actions}
      />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
  return onReact
}

const addButton = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Add a reaction' })

describe('a message with reactions in « All on the left »', () => {
  it('shows a reaction of one person with its number', async () => {
    renderMessage(true)
    const pill = await screen.findByTestId('reaction')
    expect(pill.textContent.replace(/\s/g, '')).toBe('😊1')
  })

  it('has an « Add a reaction » button after the pills', async () => {
    renderMessage(true)
    const pill = await screen.findByTestId('reaction')
    const add = await screen.findByRole('button', { name: 'Add a reaction' })
    expect(
      Boolean(
        pill.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
    expect(add.closest('[data-testid="reactions"]')).toBe(
      pill.closest('[data-testid="reactions"]')
    )
  })

  it('opens the emoji picker from it, and picking an emoji reacts with it', async () => {
    const onReact = renderMessage(true)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a reaction' })
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Pick 🎉' }))
    expect(onReact).toHaveBeenCalledWith('🎉')
    expect(screen.queryByRole('button', { name: 'Pick 🎉' })).toBeNull()
  })

  it('has no such button on a message without reactions', async () => {
    renderMessage(true, { reactions: [] })
    await screen.findByText('Count me in')
    expect(addButton()).toBeNull()
  })
})

describe('a message with reactions in bubbles (guard)', () => {
  it('shows a reaction of one person without a number', async () => {
    renderMessage(false)
    const pill = await screen.findByTestId('reaction')
    expect(pill.textContent.replace(/\s/g, '')).toBe('😊')
  })

  it('has no « Add a reaction » button', async () => {
    renderMessage(false)
    const reactions = await screen.findByTestId('reactions')
    expect(
      within(reactions).queryByRole('button', { name: 'Add a reaction' })
    ).toBeNull()
    expect(addButton()).toBeNull()
  })
})
