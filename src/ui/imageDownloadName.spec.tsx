/** @jest-environment jsdom */
// Issue #1254, expected result: « The image is saved in its original format,
// preserving its filename and extension ». The browser names by itself what
// its own « Save image as… » saves from a blob; the name the app controls is
// the one of its own « Download » (the menu of the message, the button of
// the viewer).
//
// Need (D759): « Download » saves the image under the name its sender gave
// it, made safe for a file system, with an extension from its type when the
// name has none (the Twake Flutter client sends an image without a name: it
// reads « image » here).
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { useMessageActions } from './useMessageActions'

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
  name: 'holiday.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

/** The message of a conversation, with the menu the conversation gives it. */
function InConversation({ message }: { message: Message }): ReactElement {
  const { actionsFor } = useMessageActions(
    ROOM,
    () => undefined,
    () => Promise.resolve(undefined),
    true,
    ROOM
  )
  return (
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actionsFor(message)}
    />
  )
}

let downloads: jest.SpyInstance

/** Shows the image sent as `attachment` in its conversation. */
async function showImage(attachment: Attachment): Promise<void> {
  const message = aMessage({ id: '$i', text: '', attachment, sentAt: 1 })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  repository.attachmentContents.set(message.id, new Uint8Array([1, 2, 3]))
  renderInChatApp(<InConversation message={message} />, repository)
  await waitFor(() => {
    expect(document.querySelector('img[src]')).not.toBeNull()
  })
}

/** The link the app clicked to save a file: its name and what it holds. */
async function savedFile(): Promise<{ name: string; href: string }> {
  await waitFor(() => {
    expect(downloads).toHaveBeenCalledTimes(1)
  })
  const link = downloads.mock.contexts[0] as HTMLAnchorElement
  return { name: link.download, href: link.getAttribute('href') ?? '' }
}

/** « Download » of the full-screen viewer. */
async function downloadFromViewer(): Promise<{ name: string; href: string }> {
  fireEvent.click(screen.getByRole('button', { name: 'chat.openImage' }))
  const viewer = await screen.findByTestId(
    'image-viewer',
    {},
    { timeout: 15_000 }
  )
  fireEvent.click(within(viewer).getByRole('button', { name: 'chat.download' }))
  return savedFile()
}

/** « Download » of the menu of the message, opened by a right click. */
async function downloadFromMenu(): Promise<{ name: string; href: string }> {
  const image = document.querySelector('img[src]')
  if (!image) throw new Error('no image shown')
  fireEvent.contextMenu(image, { button: 2, clientX: 120, clientY: 200 })
  fireEvent.click(screen.getByRole('menuitem', { name: 'chat.downloadFile' }))
  return savedFile()
}

/** Whether a name holds what no file system takes: separators, controls. */
const isUnsafe = (name: string): boolean =>
  Array.from(name).some(char => {
    const code = char.charCodeAt(0)
    return char === '/' || char === '\\' || code < 0x20 || code === 0x7f
  })

jest.setTimeout(20_000)

beforeEach(() => {
  ;({ downloads } = stubMediaBrowser())
})
afterEach(() => {
  downloads.mockRestore()
})

describe('« Download » of the viewer', () => {
  it('saves the image under the name its sender gave it, as an image of its type', async () => {
    await showImage(photo)

    expect(await downloadFromViewer()).toEqual({
      name: 'holiday.png',
      href: 'blob:image/png'
    })
  })

  it('adds the extension of its type to an image sent without one', async () => {
    // What an image of the Twake Flutter client reads as: no name at all
    await showImage({ ...photo, name: 'image' })

    expect((await downloadFromViewer()).name).toBe('image.png')
  })

  it('adds .jpg or .jpeg to a JPEG sent without an extension', async () => {
    await showImage({ ...photo, name: 'IMG_2041', mimeType: 'image/jpeg' })

    expect((await downloadFromViewer()).name).toMatch(/^IMG_2041\.jpe?g$/)
  })

  it('keeps a name that already has an extension, with its dots', async () => {
    await showImage({ ...photo, name: 'plan.v2.final.PNG' })

    expect((await downloadFromViewer()).name).toBe('plan.v2.final.PNG')
  })

  it('saves under a name without path separators or control characters, extension kept', async () => {
    await showImage({ ...photo, name: '../..\\secret/holi\u0000day\n.png' })

    const { name } = await downloadFromViewer()

    expect({ name, isUnsafe: isUnsafe(name) }).toEqual({
      name,
      isUnsafe: false
    })
    expect(name).toMatch(/day.*\.png$/)
  })

  it('frees the copy it made of the file once it is saved', async () => {
    await showImage(photo)
    const revoked = jest.spyOn(URL, 'revokeObjectURL')

    const { href } = await downloadFromViewer()

    expect(revoked).toHaveBeenCalledWith(href)
    revoked.mockRestore()
  })
})

describe('« Download » of the menu of the message', () => {
  it('saves the image under the name its sender gave it, as an image of its type', async () => {
    await showImage(photo)

    expect(await downloadFromMenu()).toEqual({
      name: 'holiday.png',
      href: 'blob:image/png'
    })
  })

  it('adds the extension of its type to an image sent without one', async () => {
    await showImage({ ...photo, name: 'image', mimeType: 'image/webp' })

    expect((await downloadFromMenu()).name).toBe('image.webp')
  })

  it('saves under a name without path separators or control characters, extension kept', async () => {
    await showImage({ ...photo, name: '../..\\secret/holi\u0000day\n.png' })

    const { name } = await downloadFromMenu()

    expect({ name, isUnsafe: isUnsafe(name) }).toEqual({
      name,
      isUnsafe: false
    })
    expect(name).toMatch(/day.*\.png$/)
  })
})
