/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'
import { MessageItem } from './MessageItem'
import { SharedContent } from './SharedContent'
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
  canStreamMedia: () => true
}))

const ROOM = '!r'
const MEDIA_PATH = '/_matrix/client/v1/media/'
const mediaUrlOf = (messageId: string): string =>
  `https://hs.test${MEDIA_PATH}download/hs.test/${messageId.slice(1)}`

const photo: Attachment = {
  kind: 'image',
  name: 'holiday.png',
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
    attachment: { ...photo, name: `holiday-${String(index)}.png` },
    sentAt: index
  })

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  onDownload: jest.fn(),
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
    repository.streamUrls.set(message.id, mediaUrlOf(message.id))
  })
  return repository
}

async function shownImage(root: HTMLElement): Promise<HTMLImageElement> {
  return waitFor(() => {
    const image = root.querySelector<HTMLImageElement>('img[src]')
    if (!image) throw new Error('no image shown yet')
    return image
  })
}

function rightClick(image: HTMLElement): boolean {
  const point = { clientX: 120, clientY: 200 }
  fireEvent.mouseDown(image, { button: 2, buttons: 2, ...point })
  return !fireEvent.contextMenu(image, { button: 2, ...point })
}

function expectNothingSavedAsJson(image: HTMLImageElement): void {
  const isTakenByApp = rightClick(image)
  const src = image.getAttribute('src') ?? ''
  expect({
    isTakenByApp,
    browserWouldFetch: src.includes(MEDIA_PATH)
  }).not.toEqual({ isTakenByApp: false, browserWouldFetch: true })
}

jest.setTimeout(20_000)

beforeEach(() => {
  stubMediaBrowser()
})

it('a right click on the image of a message opens the menu of the message, which offers to download the file', async () => {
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
  const image = await shownImage(document.body)

  expect(rightClick(image)).toBe(true)

  const menu = screen.getByRole('menu', { name: 'chat.actions' })
  expect(
    within(menu).getByRole('menuitem', { name: 'chat.downloadFile' })
  ).not.toBeNull()
})

it('a right click on an image of an album opens the menu of that image, which offers to download the file', async () => {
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
  const tile = document.getElementById('message-$i1')
  if (!tile) throw new Error('no first image in the album')
  const image = await shownImage(tile)

  expect(rightClick(image)).toBe(true)

  const menu = screen.getByRole('menu', { name: 'chat.actions' })
  expect(
    within(menu).getByRole('menuitem', { name: 'chat.downloadFile' })
  ).not.toBeNull()
})

it('the image of a message never leaves the browser a media URL to save', async () => {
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

  expectNothingSavedAsJson(await shownImage(document.body))
})

it('the image of a message being ticked (selection mode) never leaves the browser a media URL to save', async () => {
  const message = anImage(1)
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actions()}
      selection={{ isChecked: false, onToggle: jest.fn() }}
    />,
    repositoryOf([message])
  )

  expectNothingSavedAsJson(await shownImage(document.body))
})

it('the image of the viewer never leaves the browser a media URL to save', async () => {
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
  await shownImage(document.body)
  fireEvent.click(screen.getByRole('button', { name: 'chat.openImage' }))
  const viewer = await screen.findByTestId(
    'image-viewer',
    {},
    { timeout: 15_000 }
  )

  expectNothingSavedAsJson(await shownImage(viewer))
})

it('an image of the Media tab of the room info never leaves the browser a media URL to save', async () => {
  const message = anImage(1)
  renderInChatApp(
    <SharedContent roomId={ROOM} tab="media" />,
    repositoryOf([message])
  )
  const tile = await screen.findByRole('button', { name: 'holiday-1.png' })

  expectNothingSavedAsJson(await shownImage(tile))
})
