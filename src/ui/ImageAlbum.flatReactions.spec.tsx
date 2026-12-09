/** @jest-environment jsdom */
// Figma « left alignment » (Clément, 2026-12-09), « All on the left » only:
// an album whose image has a reaction shows « 😊 1 » for one person and, after
// the pills, a button « Add a reaction » that opens the emoji picker; picking
// an emoji reacts. Bubbles: neither (the number only from two people, no
// button).
import { fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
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

const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

const anImage = (index: number): Message =>
  aMessage({
    id: `$i${String(index)}`,
    text: '',
    attachment: { ...photo, name: `photo-${String(index)}.png` },
    sentAt: index,
    reactions:
      index === 1
        ? [
            {
              key: '😊',
              count: 1,
              ownReactionId: null,
              senders: [{ userId: '@bob:t', name: 'Bob', avatarUrl: null }]
            }
          ]
        : []
  })

function renderAlbum(isAllLeft: boolean): jest.Mock {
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
  const messages = [anImage(1), anImage(2)]
  renderInChatApp(
    <I18nProvider lang="en">
      <ImageAlbum
        roomId={ROOM}
        messages={messages}
        isFirstOfGroup
        isLastOfGroup
        actionsFor={() => actions}
      />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
  return onReact
}

const addButton = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Add a reaction' })

describe('an album with a reaction in « All on the left »', () => {
  it('shows a reaction of one person with its number', async () => {
    renderAlbum(true)
    const pill = await screen.findByTestId('reaction')
    expect(pill.textContent.replace(/\s/g, '')).toBe('😊1')
  })

  it('has an « Add a reaction » button after the pills', async () => {
    renderAlbum(true)
    const pill = await screen.findByTestId('reaction')
    const add = await screen.findByRole('button', { name: 'Add a reaction' })
    expect(
      Boolean(
        pill.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
  })

  it('opens the emoji picker from it, and picking an emoji reacts with it', async () => {
    const onReact = renderAlbum(true)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Add a reaction' })
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Pick 🎉' }))
    expect(onReact).toHaveBeenCalledWith('🎉')
    expect(screen.queryByRole('button', { name: 'Pick 🎉' })).toBeNull()
  })
})

describe('an album with a reaction in bubbles (guard)', () => {
  it('shows a reaction of one person without a number', async () => {
    renderAlbum(false)
    const pill = await screen.findByTestId('reaction')
    expect(pill.textContent.replace(/\s/g, '')).toBe('😊')
  })

  it('has no « Add a reaction » button', async () => {
    renderAlbum(false)
    await screen.findByTestId('reaction')
    expect(addButton()).toBeNull()
  })
})
