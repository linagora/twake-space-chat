/** @jest-environment jsdom */
// Issue #1254: « Save image as… » on the image of the media viewer saved a
// .json file with a generated name. Chrome fetches that URL again, outside
// the service worker, so a homeserver media URL (authenticated media) comes
// back as the JSON error « M_MISSING_TOKEN ». Need: what the browser is given
// to save must be the image itself, a blob URL typed as an image, never the
// authenticated URL of the homeserver.
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
// The service worker controls the page: the media URL of the homeserver streams
jest.mock('./mediaWorker', () => ({
  ...jest.requireActual<object>('./mediaWorker'),
  canStreamMedia: () => true
}))

const ROOM = '!r'
const MEDIA_URL =
  'https://hs.test/_matrix/client/v1/media/download/hs.test/AbCdEf123'

const photo: Attachment = {
  kind: 'image',
  name: 'holiday.png',
  mimeType: 'image/png',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: null
}

jest.setTimeout(20_000)

beforeEach(() => {
  stubMediaBrowser()
})

/** The image of an unencrypted room, opened in the media viewer. */
async function openViewer(): Promise<HTMLElement> {
  const message = aMessage({ id: '$i', text: '', attachment: photo, sentAt: 1 })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  repository.attachmentContents.set(message.id, new Uint8Array([1, 2, 3]))
  repository.streamUrls.set(message.id, MEDIA_URL)
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    repository
  )
  // The image opens once it is there
  await waitFor(() => {
    expect(document.querySelector('img[src]')).not.toBeNull()
  })
  fireEvent.click(screen.getByRole('button', { name: 'chat.openImage' }))
  return screen.findByTestId('image-viewer', {}, { timeout: 15_000 })
}

it('hands the browser the image itself to save, never the authenticated URL of the homeserver (#1254)', async () => {
  const viewer = await openViewer()

  await waitFor(() => {
    expect(viewer.querySelector('img')).not.toBeNull()
  })
  const src = viewer.querySelector('img')?.getAttribute('src') ?? ''
  // The homeserver URL needs a token the browser adds only inside the page:
  // « Save image as… » fetches it without, and saves the JSON error
  expect(src).not.toContain('/_matrix/client/v1/media/')
})

it('serves the image of the viewer as a blob typed as an image, so the saved file is an image (#1254)', async () => {
  const viewer = await openViewer()

  await waitFor(() => {
    expect(viewer.querySelector('img')?.getAttribute('src')).toBe(
      'blob:image/png'
    )
  })
})
