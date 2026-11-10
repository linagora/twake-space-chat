/** @jest-environment jsdom */
// A right click anywhere on a message opens the menu of its « … » under the
// pointer (D171, D234; Clément, 2026-11-10). On macOS the browser selects the
// word under the pointer between the press of the right button and the
// contextmenu event: that selection is the browser's, not the reader's, and
// must not give the menu back to the browser. Only a text selected before
// the right button went down keeps the menu of the browser. An album is one
// bubble whose caption goes with its last image (D89): a right click on the
// caption or the name opens the menu of that last image.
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
const TEXT = 'Lunch is ready downstairs'
const CAPTION = 'Our holiday by the sea'
const AUTHOR = 'Alice'
const POINT = { clientX: 120, clientY: 200 }

const photo: Attachment = {
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

const anImage = (index: number, text = ''): Message =>
  aMessage({
    id: `$i${String(index)}`,
    senderName: AUTHOR,
    text,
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

function renderTextMessage(): void {
  const message = aMessage({ id: '$m', text: TEXT })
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

/** Two images of Alice, the caption on the last one. */
function renderAlbum(): void {
  const messages = [anImage(1), anImage(2, CAPTION)]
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

/** The right button goes down on `target`, as a mouse does it. */
function pressRightButton(target: Element): void {
  const init = { bubbles: true, cancelable: true, button: 2, buttons: 2 }
  const down = new MouseEvent('pointerdown', { ...init, ...POINT })
  Object.defineProperty(down, 'pointerType', { value: 'mouse' })
  fireEvent(target, down)
  fireEvent.mouseDown(target, { ...init, ...POINT })
}

/** The contextmenu of the right click; false when the page took it. */
const openContextMenu = (target: Element): boolean =>
  fireEvent.contextMenu(target, { button: 2, ...POINT })

/** Selects `word` in the text of `element`, as the browser does. */
function selectWord(element: Element, word: string): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const start = node.textContent?.indexOf(word) ?? -1
    if (start < 0) continue
    const range = document.createRange()
    range.setStart(node, start)
    range.setEnd(node, start + word.length)
    const selection = document.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    expect(selection?.toString()).toBe(word)
    return
  }
  throw new Error(`no « ${word} » in the element`)
}

const actionsMenu = (): HTMLElement | null =>
  screen.queryByRole('menu', { name: 'chat.actions' })

/** The « … » of the image of the album sent as `messageId`. */
function moreOfImage(messageId: string): HTMLElement {
  const tile = document.getElementById(`message-${messageId}`)
  if (!tile) throw new Error(`no image ${messageId} in the album`)
  return within(tile).getByRole('button', { name: 'chat.actions' })
}

/**
 * Waits for the images of the album, then holds the « … » of each image
 * (an open menu hides the rest of the page from the queries) and the button
 * that opens the first one.
 */
async function albumShown(): Promise<{
  firstMenu: HTMLElement
  lastMenu: HTMLElement
  firstImage: HTMLElement
}> {
  await waitFor(() => {
    expect(document.querySelector('img[src="blob:image/png"]')).not.toBeNull()
  })
  const [firstImage] = screen.getAllByRole('button', { name: 'chat.openImage' })
  if (!firstImage) throw new Error('no image in the album')
  return {
    firstMenu: moreOfImage('$i1'),
    lastMenu: moreOfImage('$i2'),
    firstImage
  }
}

const isOpen = (more: HTMLElement): string | null =>
  more.getAttribute('aria-expanded')

beforeEach(() => {
  stubMediaBrowser()
})
afterEach(() => {
  document.getSelection()?.removeAllRanges()
})

it('a right click on the text of a message opens its menu even when the browser selects the word under the pointer', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  pressRightButton(text)
  // macOS selects the word under the pointer before the contextmenu
  selectWord(text, 'ready')

  expect(openContextMenu(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a text the reader selected before the right click keeps the menu of the browser', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'ready')
  pressRightButton(text)

  expect(openContextMenu(text)).toBe(true)
  expect(actionsMenu()).toBeNull()
})

it('a right click on the caption of an album opens the menu of its last image', async () => {
  renderAlbum()
  const { firstMenu, lastMenu } = await albumShown()

  const caption = screen.getByText(CAPTION)
  pressRightButton(caption)

  expect(openContextMenu(caption)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
  expect(isOpen(lastMenu)).toBe('true')
  expect(isOpen(firstMenu)).toBe('false')
})

it('a right click on the caption of an album opens the menu of its last image even when the browser selects a word', async () => {
  renderAlbum()
  const { firstMenu, lastMenu } = await albumShown()

  const caption = screen.getByText(CAPTION)
  pressRightButton(caption)
  selectWord(caption, 'holiday')

  expect(openContextMenu(caption)).toBe(false)
  expect(isOpen(lastMenu)).toBe('true')
  expect(isOpen(firstMenu)).toBe('false')
})

it('a right click on the name of the author of an album opens the menu of its last image', async () => {
  renderAlbum()
  const { firstMenu, lastMenu } = await albumShown()

  const author = screen.getByText(AUTHOR)
  pressRightButton(author)

  expect(openContextMenu(author)).toBe(false)
  expect(isOpen(lastMenu)).toBe('true')
  expect(isOpen(firstMenu)).toBe('false')
})

it('a right click on the time of an album opens the menu of its last image', async () => {
  renderAlbum()
  const { firstMenu, lastMenu } = await albumShown()
  // The bubble is named « author, time »
  const name = screen
    .getByLabelText(new RegExp(`^${AUTHOR}, `))
    .getAttribute('aria-label')
  const time = screen.getByText(name?.slice(`${AUTHOR}, `.length) ?? '')

  pressRightButton(time)

  expect(openContextMenu(time)).toBe(false)
  expect(isOpen(lastMenu)).toBe('true')
  expect(isOpen(firstMenu)).toBe('false')
})

it('a right click on an image of an album opens the menu of that image', async () => {
  renderAlbum()
  const { firstMenu, lastMenu, firstImage } = await albumShown()

  pressRightButton(firstImage)

  expect(openContextMenu(firstImage)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
  expect(isOpen(firstMenu)).toBe('true')
  expect(isOpen(lastMenu)).toBe('false')
})

it('a right click on an image of an album opens its menu even when the browser selects a word meanwhile', async () => {
  renderAlbum()
  const { firstMenu, firstImage } = await albumShown()

  pressRightButton(firstImage)
  selectWord(screen.getByText(CAPTION), 'sea')

  expect(openContextMenu(firstImage)).toBe(false)
  expect(isOpen(firstMenu)).toBe('true')
})
