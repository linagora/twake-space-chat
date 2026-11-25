/** @jest-environment jsdom */
// The timeline, the tiles of an album and the Media tab show an image from
// the thumbnail its event carries (`thumbnail_url`, `thumbnail_file`: D429
// sends them, other clients too), never by downloading the whole file for a
// box about 320 px wide. The viewer and Download keep the full file. A GIF,
// an SVG, a PNG and an image without a thumbnail stay on the full file; a
// thumbnail that fails falls back to it (perf bench, 2026-11-21).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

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
// jsdom has no service worker: a spec says when the media URLs stream, and
// which of them the <img> failed to load
let mockStreams = false
const mockFailedUrls = new Set<string>()
const mockFailureListeners = new Set<() => void>()
jest.mock('./mediaWorker', () => ({
  ...jest.requireActual<object>('./mediaWorker'),
  canStreamMedia: () => mockStreams,
  isStreamFailed: (url: string) => mockFailedUrls.has(url),
  subscribeStreamFailures: (listener: () => void) => {
    mockFailureListeners.add(listener)
    return () => mockFailureListeners.delete(listener)
  }
}))

jest.setTimeout(20_000)

const ROOM = '!r'
const MEDIA = 'https://hs.test/_matrix/client/v1/media/download/hs.test'
const FULL_URL = `${MEDIA}/full`
const THUMBNAIL_URL = `${MEDIA}/thumbnail`
// The file is 3 bytes and its thumbnail 1: a blob URL says its size
const FULL_BYTES = new Uint8Array([1, 2, 3])
const THUMBNAIL_BYTES = new Uint8Array([9])
const FULL_BLOB = /^blob:.*#3$/
const THUMBNAIL_BLOB = /^blob:.*#1$/

const photo: Attachment = {
  kind: 'image',
  name: 'photo.jpg',
  mimeType: 'image/jpeg',
  size: 2_400_000,
  isEncrypted: false,
  dimensions: { width: 4000, height: 3000 },
  duration: null,
  hasThumbnail: true
}

const anImage = (attachment: Partial<Attachment> = {}, id = '$i'): Message =>
  aMessage({ id, text: '', attachment: { ...photo, ...attachment }, sentAt: 1 })

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

let media: ReturnType<typeof stubMediaBrowser>
// The downloads asked from the repository: (room, message, thumbnail?)
let contentCalls: jest.SpyInstance<unknown, [string, string, boolean?]>
beforeEach(() => {
  mockStreams = false
  mockFailedUrls.clear()
  mockFailureListeners.clear()
  media = stubMediaBrowser()
  URL.createObjectURL = (blob: Blob) => `blob:${blob.type}#${String(blob.size)}`
})

interface Served {
  /** An unencrypted room under the media worker: the media URLs stream. */
  isClear?: boolean
  /** Whether the homeserver gives the thumbnail (else it is not found). */
  hasThumbnailBytes?: boolean
}

/** A room holding the messages, the file of each served, and its thumbnail. */
function roomOf(
  messages: Message[],
  { isClear = false, hasThumbnailBytes = true }: Served = {}
): InMemoryChatRepository {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: {
      [ROOM]: messages.map(message => ({
        ...message,
        attachment: message.attachment && {
          ...message.attachment,
          isEncrypted: !isClear
        }
      }))
    }
  })
  messages.forEach(message => {
    repository.attachmentContents.set(message.id, FULL_BYTES)
    if (!message.attachment?.hasThumbnail) return
    if (hasThumbnailBytes) {
      repository.thumbnailContents.set(message.id, THUMBNAIL_BYTES)
    }
    if (isClear) repository.thumbnailStreamUrls.set(message.id, THUMBNAIL_URL)
  })
  if (isClear) {
    messages.forEach(message => {
      repository.streamUrls.set(message.id, FULL_URL)
    })
  }
  mockStreams = isClear
  contentCalls = jest.spyOn(repository, 'fetchAttachmentContent')
  return repository
}

function renderMessage(
  message: Message,
  served: Served = {}
): InMemoryChatRepository {
  const repository = roomOf([message], served)
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    repository
  )
  return repository
}

function renderAlbum(served: Served = {}): InMemoryChatRepository {
  const messages = [anImage({}, '$i1'), anImage({}, '$i2')]
  const repository = roomOf(messages, served)
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => actions()}
    />,
    repository
  )
  return repository
}

function renderMediaTab(served: Served = {}): InMemoryChatRepository {
  const repository = roomOf([anImage()], served)
  renderInChatApp(<SharedContent roomId={ROOM} tab="media" />, repository)
  return repository
}

/** How many times the whole file of a message was downloaded. */
const fullDownloads = (): number =>
  contentCalls.mock.calls.filter(([, , thumbnail]) => thumbnail !== true).length

/** How many times a thumbnail was downloaded. */
const thumbnailDownloads = (): number =>
  contentCalls.mock.calls.filter(([, , thumbnail]) => thumbnail === true).length

// Decrypted in the page in an encrypted room; in an unencrypted one the
// <img> takes the media URL of the thumbnail, as for the file (D536)
const ENCRYPTED = ['an encrypted', { isClear: false }, THUMBNAIL_BLOB] as const
const CLEAR = [
  'an unencrypted',
  { isClear: true },
  /^https:\/\/hs\.test\/.*\/thumbnail$/
] as const
const isFullFile = (src: string | null | undefined): boolean =>
  src === FULL_URL || FULL_BLOB.test(src ?? '')

/** The picture of the message in the timeline, once it shows one. */
const timelineImage = (): Promise<HTMLImageElement> =>
  waitFor(() => {
    const image = within(screen.getByTestId('image-preview')).getByRole('img')
    expect(image.getAttribute('src')).toBeTruthy()
    return image as HTMLImageElement
  })

/** The <img> of the homeserver URL fails to load, as the browser tells. */
function failStream(url: string): void {
  document.querySelectorAll(`img[src="${url}"]`).forEach(image => {
    fireEvent.error(image)
  })
  act(() => {
    mockFailedUrls.add(url)
    mockFailureListeners.forEach(listener => {
      listener()
    })
  })
}

async function openViewer(): Promise<HTMLElement> {
  await timelineImage()
  fireEvent.click(screen.getByRole('button', { name: 'chat.openImage' }))
  return screen.findByTestId('image-viewer', {}, { timeout: 15_000 })
}

describe('an image whose event carries a thumbnail', () => {
  it('shows its decrypted thumbnail in the message of an encrypted room, without downloading the file', async () => {
    renderMessage(anImage())

    const image = await timelineImage()

    expect(image.getAttribute('src')).toMatch(THUMBNAIL_BLOB)
    expect(fullDownloads()).toBe(0)
  })

  it('shows its thumbnail in the message of an unencrypted room, never the media URL of the file', async () => {
    renderMessage(anImage(), { isClear: true })

    const image = await timelineImage()

    expect(image.getAttribute('src')).toBe(THUMBNAIL_URL)
    expect(fullDownloads()).toBe(0)
  })

  it.each([ENCRYPTED, CLEAR])(
    'shows the thumbnails in the tiles of an album of %s room, without downloading the files',
    async (_room, served, thumbnail) => {
      renderAlbum(served)

      await waitFor(() => {
        const tiles = screen.getAllByTestId('album-tile')
        expect(tiles).toHaveLength(2)
        for (const tile of tiles) {
          expect(within(tile).getByRole('img').getAttribute('src')).toMatch(
            thumbnail
          )
        }
      })
      expect(fullDownloads()).toBe(0)
    }
  )

  it.each([ENCRYPTED, CLEAR])(
    'shows the thumbnail in the Media tab of %s room, without downloading the file',
    async (_room, served, thumbnail) => {
      renderMediaTab(served)

      const tile = await screen.findByRole('button', { name: 'photo.jpg' })
      await waitFor(() => {
        expect(tile.querySelector('img')?.getAttribute('src')).toMatch(
          thumbnail
        )
      })
      expect(fullDownloads()).toBe(0)
    }
  )
})

describe('where quality matters, the full file', () => {
  it.each([ENCRYPTED, CLEAR])(
    'opens the image of %s room in the viewer as its full file, never the thumbnail',
    async (_room, served, thumbnail) => {
      renderMessage(anImage(), served)
      expect((await timelineImage()).getAttribute('src')).toMatch(thumbnail)

      const viewer = await openViewer()

      // A blob in a clear room too: « Save image as » (D759)
      await waitFor(() => {
        expect(
          within(viewer)
            .getByRole('img', { name: 'photo.jpg' })
            .getAttribute('src')
        ).toMatch(FULL_BLOB)
      })
    }
  )

  it('opens the full file in the viewer after the thumbnail of the timeline fell back to the file', async () => {
    renderMessage(anImage(), { hasThumbnailBytes: false })
    expect((await timelineImage()).getAttribute('src')).toMatch(FULL_BLOB)

    const viewer = await openViewer()

    await waitFor(() => {
      expect(
        within(viewer)
          .getByRole('img', { name: 'photo.jpg' })
          .getAttribute('src')
      ).toMatch(FULL_BLOB)
    })
  })

  it('downloads the full file from the viewer of an image shown as its thumbnail', async () => {
    renderMessage(anImage())
    const viewer = await openViewer()

    fireEvent.click(within(viewer).getByTestId('image-viewer-download'))

    await waitFor(() => {
      expect(media.downloads).toHaveBeenCalled()
    })
    const link = media.downloads.mock.contexts[0] as HTMLAnchorElement
    expect(link.href).toMatch(FULL_BLOB)
  })
})

describe('images kept on the full file, whatever the event says', () => {
  it.each([
    ['a GIF (its thumbnail is a still frame)', 'dance.gif', 'image/gif'],
    ['an SVG', 'logo.svg', 'image/svg+xml'],
    ['a PNG (a JPEG thumbnail has no transparency)', 'logo.png', 'image/png']
  ])(
    'downloads the file of %s of an encrypted room, never its thumbnail',
    async (_what, name, mimeType) => {
      renderMessage(anImage({ name, mimeType }))

      await waitFor(() => {
        expect(fullDownloads()).toBeGreaterThan(0)
      })
      expect(thumbnailDownloads()).toBe(0)
    }
  )

  it.each([
    ['a GIF', 'dance.gif', 'image/gif'],
    ['a PNG', 'logo.png', 'image/png']
  ])(
    'shows %s of an unencrypted room from the media URL of its file',
    async (_what, name, mimeType) => {
      renderMessage(anImage({ name, mimeType }), {
        isClear: true
      })

      expect((await timelineImage()).getAttribute('src')).toBe(FULL_URL)
      expect(thumbnailDownloads()).toBe(0)
    }
  )

  it('shows an image without a thumbnail from its file', async () => {
    renderMessage(anImage({ hasThumbnail: false }))

    expect((await timelineImage()).getAttribute('src')).toMatch(FULL_BLOB)
    expect(thumbnailDownloads()).toBe(0)
  })
})

describe('a thumbnail that cannot be fetched', () => {
  it('falls back to the file in an encrypted room, never to a broken image', async () => {
    renderMessage(anImage(), { hasThumbnailBytes: false })

    expect((await timelineImage()).getAttribute('src')).toMatch(FULL_BLOB)
    expect(screen.queryByText('chat.imageUndisplayable')).toBeNull()
  })

  it('falls back to the file in an unencrypted room once the thumbnail fails to load', async () => {
    renderMessage(anImage(), {
      isClear: true,
      hasThumbnailBytes: false
    })
    // Shown from the thumbnail first: the file was not asked up front
    expect((await timelineImage()).getAttribute('src')).toBe(THUMBNAIL_URL)
    expect(fullDownloads()).toBe(0)

    failStream(THUMBNAIL_URL)

    await waitFor(() => {
      expect(
        isFullFile(
          within(screen.getByTestId('image-preview'))
            .getByRole('img')
            .getAttribute('src')
        )
      ).toBe(true)
    })
    expect(screen.queryByText('chat.imageUndisplayable')).toBeNull()
  })
})
