/** @jest-environment jsdom */
// A right click on the image of the full-screen viewer keeps the menu of the
// browser, so that « Copy image » is offered (Clément, 2026-11-09). The
// viewer is opened from a message: the menu of that message (D171, D234)
// stays on a right click on the bubble, never on the viewer over it.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./mediaWorker', () => ({
  ...jest.requireActual<object>('./mediaWorker'),
  canStreamMedia: () => false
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

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function repositoryOf(messages: Message[]): InMemoryChatRepository {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: messages }
  })
  messages.forEach(message => {
    repository.attachmentContents.set(message.id, new Uint8Array([1, 2, 3]))
  })
  return repository
}

function renderImageMessage(): void {
  const message = anImage(1)
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actions()}
    />,
    repositoryOf([message])
  )
}

function renderAlbum(): void {
  const messages = [anImage(1), anImage(2)]
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => actions()}
    />,
    repositoryOf(messages)
  )
}

/** Opens the first image of the screen in the viewer; its <img>. */
async function openViewer(): Promise<HTMLElement> {
  // The image opens once its preview is shown
  await waitFor(() => {
    expect(document.querySelector('img[src="blob:image/png"]')).not.toBeNull()
  })
  const [first] = screen.getAllByRole('button', { name: 'chat.openImage' })
  if (!first) throw new Error('no image to open')
  fireEvent.click(first)
  const viewer = await screen.findByTestId('image-viewer')
  return within(viewer).findByRole('img', { name: 'photo-1.png' })
}

beforeEach(() => {
  stubMediaBrowser()
})

describe('the image viewer opened from a message', () => {
  it('a right click on the image of the viewer keeps the menu of the browser', async () => {
    renderImageMessage()
    const image = await openViewer()

    // fireEvent answers false when a handler called preventDefault
    expect(fireEvent.contextMenu(image)).toBe(true)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByTestId('image-viewer')).toBeTruthy()
  })

  it('a right click on the image of the viewer opened from an album keeps the menu of the browser', async () => {
    renderAlbum()
    const image = await openViewer()

    expect(fireEvent.contextMenu(image)).toBe(true)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByTestId('image-viewer')).toBeTruthy()
  })

  it('a right click on the image in the bubble still opens the menu of the message', async () => {
    renderImageMessage()
    const [tile] = await screen.findAllByRole('button', {
      name: 'chat.openImage'
    })
    if (!tile) throw new Error('no image in the bubble')

    expect(fireEvent.contextMenu(tile)).toBe(false)
    expect(
      within(await screen.findByRole('menu')).getAllByRole('menuitem').length
    ).toBeGreaterThan(0)
  })
})
