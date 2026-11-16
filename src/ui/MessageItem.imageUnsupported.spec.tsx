/** @jest-environment jsdom */
// Issue #1164: a .tiff image is sent as an image, but Chrome cannot draw it,
// so its tile stayed a broken picture. As for a video the browser cannot
// play, the tile says « This image couldn't be displayed here. Download it
// to view. » instead.
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import en from '@/locales/en.json'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
// The real English strings: the notice is the sentence of the issue
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      const found = key
        .split('.')
        .reduce<unknown>(
          (node, part) =>
            typeof node === 'object' && node !== null
              ? (node as Record<string, unknown>)[part]
              : undefined,
          en
        )
      return typeof found === 'string'
        ? found.replace(/\{(\w+)\}/g, (_, name: string) =>
            String(params?.[name] ?? '')
          )
        : key
    },
    lang: 'en'
  })
}))

const ROOM = '!r'
const NOTICE = /This image couldn.t be displayed here\. Download it to view/i

const picture = (name: string, mimeType: string): Message => {
  const attachment: Attachment = {
    kind: 'image',
    name,
    mimeType,
    size: 1000,
    isEncrypted: false,
    dimensions: { width: 320, height: 180 },
    duration: null
  }
  return aMessage({ id: '$i', text: '', attachment, sentAt: 1 })
}

function renderPicture(message: Message): void {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  repository.attachmentContents.set(message.id, new Uint8Array([1, 2, 3]))
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    repository
  )
}

/** The <img> of the tile, once the picture was handed to it. */
const tileImage = (): Promise<HTMLImageElement> =>
  waitFor(() => {
    const image = document.querySelector('img[src]')
    if (!(image instanceof HTMLImageElement)) throw new Error('no <img> yet')
    return image
  })

describe('an image the browser cannot display', () => {
  it('says it cannot be displayed here and to download it, instead of a broken picture', async () => {
    renderPicture(picture('scan.tiff', 'image/tiff'))

    fireEvent.error(await tileImage())

    expect(await screen.findByText(NOTICE)).toBeTruthy()
    expect(document.querySelector('img[src]')).toBeNull()
  })

  it('shows no notice for an image that displays', async () => {
    renderPicture(picture('photo.png', 'image/png'))

    fireEvent.load(await tileImage())

    expect(screen.queryByText(NOTICE)).toBeNull()
    expect(document.querySelector('img[src]')).not.toBeNull()
  })
})
