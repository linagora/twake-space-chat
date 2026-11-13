/** @jest-environment jsdom */
// A voice message on its way (Clément, 2026-11-13): its play button shows a
// white X and pressing it cancels the send (`discardMessage`, the use case of
// « Discard »); the time and the clock of the bubble stay; sent, it plays.
// Key to provide in the 7 locales: voice.cancelSending (en « Cancel sending »);
// voice.cancel stays the recording's. The duration reads 00:05.
import { fireEvent, screen } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})
const voice: Attachment = {
  kind: 'audio',
  name: 'voice.ogg',
  mimeType: 'audio/ogg',
  size: 1000,
  isEncrypted: false,
  dimensions: null,
  duration: 5_000,
  voice: { waveform: [100, 500, 900] }
}

function renderVoice(overrides: Partial<Message>): InMemoryChatRepository {
  stubMediaBrowser()
  const message = aMessage({
    id: '$v',
    text: '',
    isOwn: true,
    attachment: voice,
    ...overrides
  })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  repository.attachmentContents.set('$v', new Uint8Array([1, 2, 3]))
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actions()}
    />,
    repository
  )
  return repository
}

describe('a voice message in the timeline', () => {
  it('while it is sent, its disc is a cancel X that discards the send', async () => {
    const repository = renderVoice({ sendStatus: 'sending' })

    fireEvent.click(
      await screen.findByRole('button', { name: 'voice.cancelSending' })
    )

    expect(repository.discarded).toEqual(['$v'])
    expect(screen.queryByRole('button', { name: 'voice.play' })).toBeNull()
    // The clock of the footer stays
    expect(screen.getByTestId('message-sending')).not.toBeNull()
  })

  it('once sent, the disc plays and there is no X', async () => {
    renderVoice({ sendStatus: 'sent' })

    expect(
      await screen.findByRole('button', { name: 'voice.play' })
    ).not.toBeNull()
    expect(
      screen.queryByRole('button', { name: 'voice.cancelSending' })
    ).toBeNull()
  })

  it('a failed send keeps its Retry and Discard, the disc plays', async () => {
    renderVoice({ sendStatus: 'failed' })

    expect(await screen.findByTestId('message-discard')).not.toBeNull()
    expect(screen.getByTestId('message-retry')).not.toBeNull()
    expect(
      screen.queryByRole('button', { name: 'voice.cancelSending' })
    ).toBeNull()
  })

  it('reads its duration as 00:05', async () => {
    renderVoice({ sendStatus: 'sent' })

    expect((await screen.findByTestId('voice-time')).textContent).toBe('00:05')
  })
})
