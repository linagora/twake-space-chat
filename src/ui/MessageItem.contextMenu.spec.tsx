/** @jest-environment jsdom */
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
const ELSEWHERE_ID = 'text-elsewhere'

interface Box {
  left: number
  top: number
  width: number
  height: number
}
const UNDER_POINTER: Box = { left: 100, top: 190, width: 50, height: 20 }
const AWAY: Box = { left: 400, top: 500, width: 50, height: 20 }

let selectionBoxes: Box[] = []

function clientRectsOfSelection(): DOMRectList {
  const rects = selectionBoxes.map(
    box => new DOMRect(box.left, box.top, box.width, box.height)
  )
  return Object.assign(rects, {
    item: (index: number) => rects[index] ?? null
  })
}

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

interface Point {
  clientX: number
  clientY: number
}

function pressMouse(target: Element, init: MouseEventInit): void {
  const all = { bubbles: true, cancelable: true, ...init }
  const down = new MouseEvent('pointerdown', all)
  Object.defineProperty(down, 'pointerType', { value: 'mouse' })
  fireEvent(target, down)
  fireEvent.mouseDown(target, all)
}

function pressRightButton(target: Element, point: Point = POINT): void {
  pressMouse(target, { button: 2, buttons: 2, ...point })
}

const openContextMenu = (target: Element, point: Point = POINT): boolean =>
  fireEvent.contextMenu(target, { button: 2, ...point })

const CTRL_CLICK = { button: 0, ctrlKey: true, ...POINT }

function pressWithCtrl(target: Element): void {
  pressMouse(target, { ...CTRL_CLICK, buttons: 1 })
}

const openContextMenuWithCtrl = (target: Element): boolean =>
  fireEvent.contextMenu(target, CTRL_CLICK)

const LINE_HEIGHT = 17
const LINE_TOPS = [10, 31, 52, 73]
const PARAGRAPH: Box[] = LINE_TOPS.map(top => ({
  left: 20,
  top,
  width: 300,
  height: LINE_HEIGHT
}))
const IN_LINES = 120

function selectWord(
  element: Element,
  word: string,
  boxes: Box[] = [UNDER_POINTER]
): void {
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
    selectionBoxes = boxes
    const [drawn] = selection?.getRangeAt(0).getClientRects() ?? []
    expect(drawn).toMatchObject({
      left: boxes[0]?.left,
      right: (boxes[0]?.left ?? 0) + (boxes[0]?.width ?? 0)
    })
    return
  }
  throw new Error(`no « ${word} » in the element`)
}

const actionsMenu = (): HTMLElement | null =>
  screen.queryByRole('menu', { name: 'chat.actions' })

function moreOfImage(messageId: string): HTMLElement {
  const tile = document.getElementById(`message-${messageId}`)
  if (!tile) throw new Error(`no image ${messageId} in the album`)
  return within(tile).getByRole('button', { name: 'chat.actions' })
}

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
  selectionBoxes = []
  Range.prototype.getClientRects = clientRectsOfSelection
})
afterEach(() => {
  document.getSelection()?.removeAllRanges()
  delete (Range.prototype as Partial<Range>).getClientRects
  document.getElementById(ELSEWHERE_ID)?.remove()
})

it('a right click on the text of a message opens its menu even when the browser selects the word under the pointer', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  pressRightButton(text)
  selectWord(text, 'ready')

  expect(openContextMenu(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a right click on a text the reader selected before keeps the menu of the browser', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'ready', [UNDER_POINTER])
  pressRightButton(text)

  expect(openContextMenu(text)).toBe(true)
  expect(actionsMenu()).toBeNull()
})

it('a right click on the second line of a selected text keeps the menu of the browser', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'ready downstairs', [
    { left: 300, top: 175, width: 200, height: 20 },
    { left: 20, top: 195, width: 150, height: 20 }
  ])
  pressRightButton(text)

  expect(openContextMenu(text)).toBe(true)
  expect(actionsMenu()).toBeNull()
})

it('a right click away from a text selected in the same message opens the menu of the message', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'Lunch', [AWAY])
  pressRightButton(text)

  expect(openContextMenu(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a right click on a message opens its menu when the selected text is elsewhere in the page', () => {
  renderTextMessage()
  const elsewhere = document.createElement('p')
  elsewhere.id = ELSEWHERE_ID
  elsewhere.textContent = 'A draft in the composer'
  document.body.append(elsewhere)
  const text = screen.getByText(TEXT)

  selectWord(elsewhere, 'draft', [AWAY])
  pressRightButton(text)

  expect(openContextMenu(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a right click on a message opens its menu when the browser moves a selection made elsewhere to the word under the pointer', () => {
  renderTextMessage()
  const elsewhere = document.createElement('p')
  elsewhere.id = ELSEWHERE_ID
  elsewhere.textContent = 'A draft in the composer'
  document.body.append(elsewhere)
  const text = screen.getByText(TEXT)

  selectWord(elsewhere, 'draft', [AWAY])
  pressRightButton(text)
  selectWord(text, 'ready', [UNDER_POINTER])

  expect(openContextMenu(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
  expect(document.getSelection()?.toString()).toBe('')
})

it('a right click beside the lines of a selected text, in none of them, opens the menu of the message', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'ready downstairs', [
    { left: 300, top: 190, width: 200, height: 20 },
    { left: 20, top: 210, width: 150, height: 20 }
  ])
  pressRightButton(text)

  expect(openContextMenu(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a right click between two lines of a selected paragraph keeps the menu of the browser', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)
  const point = { clientX: IN_LINES, clientY: 29 }

  selectWord(text, TEXT, PARAGRAPH)
  pressRightButton(text, point)

  expect(openContextMenu(text, point)).toBe(true)
  expect(actionsMenu()).toBeNull()
  expect(document.getSelection()?.toString()).toBe(TEXT)
})

it.each([
  ['under the second line only', 100],
  ['over the first line only', 280]
])(
  'a right click between two selected lines, beside the part they share (%s), opens the menu of the message',
  (_side, clientX) => {
    renderTextMessage()
    const text = screen.getByText(TEXT)
    const point = { clientX, clientY: 29 }

    selectWord(text, 'ready downstairs', [
      { left: 200, top: 10, width: 120, height: LINE_HEIGHT },
      { left: 20, top: 31, width: 230, height: LINE_HEIGHT }
    ])
    pressRightButton(text, point)

    expect(openContextMenu(text, point)).toBe(false)
    expect(actionsMenu()).not.toBeNull()
  }
)

it('a right click just above the first line of a selected paragraph opens the menu of the message', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)
  const point = { clientX: IN_LINES, clientY: 8 }

  selectWord(text, TEXT, PARAGRAPH)
  pressRightButton(text, point)

  expect(openContextMenu(text, point)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a right click just below the last line of a selected paragraph opens the menu of the message', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)
  const point = { clientX: IN_LINES, clientY: 92 }

  selectWord(text, TEXT, PARAGRAPH)
  pressRightButton(text, point)

  expect(openContextMenu(text, point)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a right click between two selected lines a line apart or more opens the menu of the message', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)
  const point = { clientX: IN_LINES, clientY: 40 }

  selectWord(text, TEXT, [
    { left: 20, top: 10, width: 300, height: LINE_HEIGHT },
    { left: 20, top: 52, width: 300, height: LINE_HEIGHT }
  ])
  pressRightButton(text, point)

  expect(openContextMenu(text, point)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
})

it('a Ctrl click on a text the reader selected before keeps the menu of the browser', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'ready', [UNDER_POINTER])
  pressWithCtrl(text)

  expect(openContextMenuWithCtrl(text)).toBe(true)
  expect(actionsMenu()).toBeNull()
  expect(document.getSelection()?.toString()).toBe('ready')
})

it('a Ctrl click away from a selected text opens the menu of the message', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'Lunch', [AWAY])
  pressWithCtrl(text)

  expect(openContextMenuWithCtrl(text)).toBe(false)
  expect(actionsMenu()).not.toBeNull()
  expect(document.getSelection()?.toString()).toBe('')
})

it('the menu key of the keyboard keeps the menu of the browser while a text is selected', () => {
  renderTextMessage()
  const text = screen.getByText(TEXT)

  selectWord(text, 'ready', [AWAY])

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

it('a right click on an image of an album opens its menu when the selected text is in the caption', async () => {
  renderAlbum()
  const { firstMenu, lastMenu, firstImage } = await albumShown()

  selectWord(screen.getByText(CAPTION), 'sea', [AWAY])
  pressRightButton(firstImage)

  expect(openContextMenu(firstImage)).toBe(false)
  expect(isOpen(firstMenu)).toBe('true')
  expect(isOpen(lastMenu)).toBe('false')
})
