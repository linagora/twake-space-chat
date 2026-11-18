/** @jest-environment jsdom */
// Bug: « Forward » on a tile of an album forwarded that image alone. An album
// is one message to the person who sent it, so forwarding any of its tiles
// forwards all its images, in order, through one dialog.
import { fireEvent, screen, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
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
    sentAt: index
  })

const actionsOf = (): MessageActions & {
  onForwardMany: jest.Mock
} => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() },
  onForward: jest.fn(),
  onForwardMany: jest.fn()
})

function renderAlbum(): {
  messages: Message[]
  actions: Map<string, ReturnType<typeof actionsOf>>
} {
  stubMediaBrowser()
  const messages = [1, 2, 3].map(anImage)
  const actions = new Map(messages.map(m => [m.id, actionsOf()]))
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={message => actions.get(message.id)}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: messages }
    })
  )
  return { messages, actions }
}

describe('ImageAlbum, forwarding', () => {
  it('forwarding the 2nd image of an album forwards all its images, in order', () => {
    const { messages, actions } = renderAlbum()
    const tile = screen.getAllByTestId('album-tile')[1]
    if (!tile) throw new Error('missing tile')

    fireEvent.click(within(tile).getByTestId('message-more'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'chat.forward' }))

    for (const [id, set] of actions) {
      expect(set.onForwardMany).toHaveBeenCalledTimes(id === '$i2' ? 1 : 0)
    }
    expect(actions.get('$i2')?.onForwardMany).toHaveBeenCalledWith(messages)
    // Not the image alone
    for (const set of actions.values()) {
      expect(set.onForward).not.toHaveBeenCalled()
    }
  })
})
