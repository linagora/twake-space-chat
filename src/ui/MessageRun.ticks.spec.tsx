/** @jest-environment jsdom */
// Need of 2026-12-09 (Clément): in a conversation, room or thread, the read
// ticks show only on the newest own message that is sent. Older own messages
// show none; a message being sent keeps its clock; an image album counts as
// its last message.
import { screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageRun } from './MessageRun'
import { saveDisplayPreferences } from './displayPreferences'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!r'
const photo = {
  kind: 'image' as const,
  name: 'p.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}
const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderRun(messages: Message[]): void {
  stubMediaBrowser()
  saveDisplayPreferences({
    density: 'comfortable',
    seenStyle: 'ticks',
    bubbleAlign: 'own-right'
  })
  renderInChatApp(
    <I18nProvider lang="en">
      <MessageRun
        roomId={ROOM}
        messages={messages}
        actionsFor={() => actions()}
        onOpenProfile={jest.fn()}
      />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
}

const own = (
  id: string,
  sentAt: number,
  extra: Partial<Message> = {}
): Message =>
  aMessage({ id, text: `text ${id}`, isOwn: true, sentAt, ...extra })

const ticksOf = (text: string): HTMLElement | null => {
  const row = screen.getByText(text).closest('[data-testid="message-bubble"]')
  return row?.querySelector('[data-testid="read-ticks"]') as HTMLElement | null
}

describe('the ticks of own messages in a run', () => {
  it('show on the newest own sent message only', async () => {
    renderRun([own('$a', 1), own('$b', 2)])

    await screen.findByText('text $b')
    expect(screen.getAllByTestId('read-ticks')).toHaveLength(1)
    expect(ticksOf('text $b')).not.toBeNull()
    expect(ticksOf('text $a')).toBeNull()
  })

  it('go to the previous sent message while the newest is sending', async () => {
    renderRun([own('$a', 1), own('$b', 2, { sendStatus: 'sending' })])

    await screen.findByText('text $b')
    expect(ticksOf('text $a')).not.toBeNull()
    expect(screen.getAllByTestId('read-ticks')).toHaveLength(1)
  })

  it('keep the clock of every message being sent', async () => {
    renderRun([
      own('$a', 1),
      own('$b', 2, { sendStatus: 'sending' }),
      own('$c', 3, { sendStatus: 'sending' })
    ])

    await screen.findByText('text $c')
    expect(screen.getAllByTestId('message-sending')).toHaveLength(2)
  })

  it('stay on the own message when others wrote after it', async () => {
    renderRun([
      own('$a', 1),
      aMessage({ id: '$b', text: 'text $b', sentAt: 2 })
    ])

    await screen.findByText('text $b')
    expect(screen.getAllByTestId('read-ticks')).toHaveLength(1)
  })

  it('show on an album only if it holds the newest own sent message', async () => {
    const image = (id: string, sentAt: number): Message =>
      own(id, sentAt, { text: '', attachment: photo })
    renderRun([image('$i1', 1), image('$i2', 2), own('$t', 3_000_000)])

    await screen.findByText('text $t')
    expect(screen.getAllByTestId('read-ticks')).toHaveLength(1)
    expect(ticksOf('text $t')).not.toBeNull()
  })

  it('show once on an album that is the newest own message', async () => {
    const image = (id: string, sentAt: number): Message =>
      own(id, sentAt, { text: '', attachment: photo })
    renderRun([own('$t', 1), image('$i1', 2), image('$i2', 3)])

    await screen.findByTestId('image-album')
    expect(screen.getAllByTestId('read-ticks')).toHaveLength(1)
    expect(ticksOf('text $t')).toBeNull()
  })
})
