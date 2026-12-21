/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { reportDiagnostic } from '@/app/errorReporting'
import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { MiniPlayer } from '@/ds/VideoPreview/MiniPlayer'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('@/app/errorReporting', () => ({ reportDiagnostic: jest.fn() }))

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { index?: number; count?: number }) =>
      key === 'chat.imagePosition'
        ? `${String(params?.index)} of ${String(params?.count)}`
        : key,
    lang: 'en'
  })
}))
let mockStreams = false
jest.mock('./mediaWorker', () => ({
  ...jest.requireActual<object>('./mediaWorker'),
  canStreamMedia: () => mockStreams
}))

const ROOM = '!r'
const STREAM = 'https://hs.test/_matrix/client/v1/media/download/hs.test/clip'

const clip: Attachment = {
  kind: 'video',
  name: 'clip.mp4',
  mimeType: 'video/mp4',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: 13_000
}
const photo: Attachment = {
  ...clip,
  kind: 'image',
  name: 'photo.png',
  mimeType: 'image/png',
  duration: null
}
const aVideo = (overrides: Partial<Message> = {}): Message =>
  aMessage({ id: '$v', text: '', attachment: clip, sentAt: 2, ...overrides })
const anImage = (overrides: Partial<Message> = {}): Message =>
  aMessage({ id: '$i', text: '', attachment: photo, sentAt: 1, ...overrides })
const aGif = (): Message =>
  aMessage({
    id: '$g',
    text: '',
    attachment: { ...photo, name: 'dance.gif', mimeType: 'image/gif' },
    sentAt: 1.5
  })

let media: ReturnType<typeof stubMediaBrowser>
beforeEach(() => {
  mockStreams = false
  media = stubMediaBrowser()
})

function renderRoom(
  messages: Message[],
  {
    served = messages,
    streamed = [] as Message[],
    listed = messages,
    gifsOff = false
  } = {}
): InMemoryChatRepository {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, gifsOff })],
    messages: { [ROOM]: listed }
  })
  served.forEach(message => {
    repository.attachmentContents.set(message.id, new Uint8Array([1, 2, 3]))
    if (message.attachment?.hasThumbnail) {
      repository.thumbnailContents.set(message.id, new Uint8Array([9]))
    }
  })
  streamed.forEach(message => {
    repository.streamUrls.set(message.id, STREAM)
  })
  mockStreams = streamed.length > 0
  renderInChatApp(
    <>
      <MiniPlayer />
      {messages.map(message => (
        <MessageItem
          key={message.id}
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
        />
      ))}
    </>,
    repository
  )
  return repository
}

const pressPlay = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'chat.videoPlayer.play' }))
}

async function viewerVideo(src: string): Promise<HTMLVideoElement | null> {
  const viewer = await screen.findByTestId('image-viewer')
  return waitFor(() => {
    const video = viewer.querySelector('video')
    expect(video?.getAttribute('src')).toBe(src)
    return video
  })
}

async function failVideos(src: string): Promise<void> {
  const videos = await waitFor(() => {
    const found = [
      ...document.querySelectorAll<HTMLVideoElement>(`video[src="${src}"]`)
    ]
    expect(found.length).toBeGreaterThan(0)
    return found
  })
  videos.forEach(video => fireEvent.error(video))
}

const closeViewerIfOpen = (): void => {
  const viewer = screen.queryByTestId('image-viewer')
  if (!viewer) return
  fireEvent.click(within(viewer).getByRole('button', { name: 'common.close' }))
}

it('shows a video as its still, its duration and a play button', async () => {
  renderRoom([aVideo({ attachment: { ...clip, hasThumbnail: true } })])

  expect(
    screen.getByRole('button', { name: 'chat.videoPlayer.play' })
  ).toBeTruthy()
  expect(screen.getByTestId('video-duration').textContent).toBe('0:13')
  await waitFor(() => {
    expect(screen.getByTestId('video-still').getAttribute('src')).toBe(
      'blob:image/jpeg'
    )
  })
})

it('opens the viewer of Chat at a press on play, where the video plays with its controls', async () => {
  renderRoom([aVideo()])

  pressPlay()

  const video = await viewerVideo('blob:video/mp4')
  expect(video?.controls).toBe(true)
  expect(
    video?.autoplay === true ||
      media.play.mock.contexts.some(played => played === video)
  ).toBe(true)
})

it('opens the viewer at a press on the still of the video too', async () => {
  renderRoom([aVideo({ attachment: { ...clip, hasThumbnail: true } })])
  const still = await screen.findByTestId('video-still')

  fireEvent.click(still)

  await viewerVideo('blob:video/mp4')
})

it('streams a video of an unencrypted room in the viewer, and plays its file once the stream fails', async () => {
  const video = aVideo()
  renderRoom([video], { streamed: [video] })

  pressPlay()
  await viewerVideo(STREAM)
  await failVideos(STREAM)

  await viewerVideo('blob:video/mp4')
})

it('says in the viewer that a video cannot be played here, and still downloads it', async () => {
  const video = aVideo()
  renderRoom([video], { streamed: [video] })

  pressPlay()
  await failVideos(STREAM)
  await failVideos('blob:video/mp4')

  const viewer = await screen.findByTestId('image-viewer')
  expect(await within(viewer).findByText('chat.videoUnplayable')).toBeTruthy()
  fireEvent.click(within(viewer).getByTestId('image-viewer-download'))
  await waitFor(() => {
    expect(media.downloads).toHaveBeenCalled()
  })
})

it('says in the viewer that a video cannot be played when its file does not download', async () => {
  renderRoom([aVideo()], { served: [] })

  pressPlay()

  const viewer = await screen.findByTestId('image-viewer')
  expect(await within(viewer).findByText('chat.videoUnplayable')).toBeTruthy()
  expect(within(viewer).getByTestId('image-viewer-download')).toBeTruthy()
})

it('never turns a video whose stream and file both fail into a line that downloads it', async () => {
  const video = aVideo()
  renderRoom([video], { streamed: [video] })

  pressPlay()
  await failVideos(STREAM)
  await failVideos('blob:video/mp4')
  closeViewerIfOpen()

  expect(screen.queryByRole('button', { name: /clip\.mp4/ })).toBeNull()
  pressPlay()
  expect(await screen.findByTestId('image-viewer')).toBeTruthy()
  expect(media.downloads).not.toHaveBeenCalled()
})

it('gives back the video tile when the viewer is closed', async () => {
  renderRoom([aVideo()])
  pressPlay()
  await viewerVideo('blob:video/mp4')

  closeViewerIfOpen()

  await waitFor(() => {
    expect(screen.queryByTestId('image-viewer')).toBeNull()
  })
  expect(
    screen.getByRole('button', { name: 'chat.videoPlayer.play' })
  ).toBeTruthy()
})

it('steps from an image to the newer video of the room, the newest last', async () => {
  renderRoom([anImage(), aVideo()])
  await waitFor(() => {
    expect(document.querySelector('img[src="blob:image/png"]')).not.toBeNull()
  })
  fireEvent.click(screen.getByRole('button', { name: 'chat.openImage' }))
  const viewer = await screen.findByTestId('image-viewer')

  fireEvent.click(await within(viewer).findByTestId('image-viewer-next'))

  await viewerVideo('blob:video/mp4')
  expect(
    screen.getByTestId('image-viewer-next').getAttribute('aria-disabled')
  ).toBe('true')
})

it('steps from a video back to the older image of the room', async () => {
  renderRoom([anImage(), aVideo()])
  pressPlay()
  const viewer = await screen.findByTestId('image-viewer')

  fireEvent.click(await within(viewer).findByTestId('image-viewer-previous'))

  await waitFor(() => {
    const shown = screen.getByTestId('image-viewer')
    expect(shown.querySelector('img')?.getAttribute('src')).toBe(
      'blob:image/png'
    )
    expect(shown.querySelector('video')).toBeNull()
  })
})

it('folds the video of the viewer to the corner player (D394)', async () => {
  renderRoom([aVideo()])
  pressPlay()
  await viewerVideo('blob:video/mp4')

  fireEvent.click(screen.getByTestId('video-viewer-compact'))

  expect(await screen.findByTestId('video-mini')).toBeTruthy()
})

it('says in the viewer that a video which does not stream (an encrypted room) cannot be played as soon as its file fails', async () => {
  renderRoom([aVideo({ attachment: { ...clip, isEncrypted: true } })])

  pressPlay()
  await viewerVideo('blob:video/mp4')
  await failVideos('blob:video/mp4')

  const viewer = screen.getByTestId('image-viewer')
  expect(await within(viewer).findByText('chat.videoUnplayable')).toBeTruthy()
})

it('does not download the file of a video again once it cannot be played', async () => {
  const repository = renderRoom([aVideo()])
  const downloads = jest.spyOn(repository, 'fetchAttachmentContent')

  pressPlay()
  await viewerVideo('blob:video/mp4')
  await failVideos('blob:video/mp4')
  await screen.findByText('chat.videoUnplayable')
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20))
  })

  expect(
    downloads.mock.calls.filter(([, messageId]) => messageId === '$v')
  ).toHaveLength(1)
})

it('skips the GIFs of a room that has them off when stepping (D146)', async () => {
  renderRoom([anImage(), aGif(), aVideo()], { gifsOff: true })
  pressPlay()
  const viewer = await screen.findByTestId('image-viewer')

  fireEvent.click(await within(viewer).findByTestId('image-viewer-previous'))

  await waitFor(() => {
    expect(
      screen
        .getByTestId('image-viewer')
        .querySelector('img')
        ?.getAttribute('src')
    ).toBe('blob:image/png')
  })
})

it('steps through the GIFs of a room that has them on', async () => {
  renderRoom([anImage(), aGif(), aVideo()])
  pressPlay()
  const viewer = await screen.findByTestId('image-viewer')

  fireEvent.click(await within(viewer).findByTestId('image-viewer-previous'))

  await waitFor(() => {
    expect(
      screen
        .getByTestId('image-viewer')
        .querySelector('img')
        ?.getAttribute('src')
    ).toBe('blob:image/gif')
  })
})

it('shows the video opened even when the room list of media does not hold it yet', async () => {
  const video = aVideo()
  renderRoom([video], { listed: [anImage()], served: [video, anImage()] })

  pressPlay()

  await viewerVideo('blob:video/mp4')
})

it('describes the image opened by its caption, and the others by their name', async () => {
  const sunset = anImage({ text: 'Sunset over the port' })
  const later = aMessage({
    id: '$i2',
    text: '',
    attachment: { ...photo, name: 'later.png' },
    sentAt: 3
  })
  renderRoom([sunset, later])
  await waitFor(() => {
    expect(document.querySelectorAll('img[src="blob:image/png"]')).toHaveLength(
      2
    )
  })
  const [first] = screen.getAllByRole('button', { name: 'chat.openImage' })
  if (!first) throw new Error('no image to open')
  fireEvent.click(first)
  const viewer = await screen.findByTestId('image-viewer')
  await waitFor(() => {
    expect(viewer.querySelector('img')?.getAttribute('alt')).toBe(
      'Sunset over the port'
    )
  })

  fireEvent.click(await within(viewer).findByTestId('image-viewer-next'))

  await waitFor(() => {
    expect(
      screen
        .getByTestId('image-viewer')
        .querySelector('img')
        ?.getAttribute('alt')
    ).toBe('later.png')
  })
})

it('says where the video opened stands among the media of the room', async () => {
  renderRoom([anImage(), aVideo()])

  pressPlay()

  const viewer = await screen.findByTestId('image-viewer')
  expect(await within(viewer).findByText('2 of 2')).toBeTruthy()
})

async function foldPlaying(isPlaying: boolean): Promise<HTMLVideoElement> {
  renderRoom([aVideo()])
  pressPlay()
  const video = await viewerVideo('blob:video/mp4')
  Object.defineProperty(video, 'paused', { value: !isPlaying })
  media.play.mockClear()
  fireEvent.click(screen.getByTestId('video-viewer-compact'))
  const mini = (await screen.findByTestId('video-mini')).querySelector('video')
  if (!mini) throw new Error('no video in the corner')
  fireEvent.loadedMetadata(mini)
  return mini
}

it('goes on playing in the corner when the video of the viewer was playing (D394)', async () => {
  const mini = await foldPlaying(true)

  expect(media.play.mock.contexts).toContain(mini)
})

it('stays paused in the corner when the video of the viewer was paused (D394)', async () => {
  const mini = await foldPlaying(false)

  expect(media.play.mock.contexts).not.toContain(mini)
})

describe('reporting a video the viewer cannot play (Sentry)', () => {
  const mov: Attachment = {
    ...clip,
    name: 'secret-holiday.mov',
    mimeType: 'video/quicktime'
  }
  const report = jest.mocked(reportDiagnostic)

  beforeEach(() => report.mockClear())

  function firstReport(): {
    error: Error
    context: Parameters<typeof reportDiagnostic>[1]
  } {
    const call = report.mock.calls[0]
    if (!call || !(call[0] instanceof Error)) {
      throw new Error('no error was reported')
    }
    return { error: call[0], context: call[1] }
  }

  async function failFileWith(
    src: string,
    code: number,
    message: string
  ): Promise<void> {
    const video = await viewerVideo(src)
    if (!video) throw new Error('no video in the viewer')
    Object.defineProperty(video, 'error', {
      configurable: true,
      value: { code, message }
    })
    fireEvent.error(video)
  }

  it('reports once, as a play failure with the media error code, its message and the mime type, when the file fails after the stream', async () => {
    const video = aVideo({ attachment: mov })
    renderRoom([video], { streamed: [video] })

    pressPlay()
    await failVideos(STREAM)
    await failFileWith(
      'blob:video/quicktime',
      4,
      'DEMUXER_ERROR_COULD_NOT_OPEN'
    )
    await screen.findByText('chat.videoUnplayable')

    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    const { error, context } = firstReport()
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toContain('DEMUXER_ERROR_COULD_NOT_OPEN')
    expect(error.message).toContain('video/quicktime')
    expect(error.message).not.toContain('secret-holiday')
    expect(context).toEqual({
      area: 'video',
      operation: 'play',
      cause: { errorClass: 'MEDIA_ERR_4' }
    })
  })

  it('reports a play failure too where the file is the only source (an encrypted room)', async () => {
    renderRoom([aVideo({ attachment: { ...mov, isEncrypted: true } })])

    pressPlay()
    await failFileWith('blob:video/quicktime', 3, 'PIPELINE_ERROR_DECODE')
    await screen.findByText('chat.videoUnplayable')

    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    const { error, context } = firstReport()
    expect(context).toEqual({
      area: 'video',
      operation: 'play',
      cause: { errorClass: 'MEDIA_ERR_3' }
    })
    expect(error.message).not.toContain('secret-holiday')
  })

  it('reports once, as a download failure, when the file does not download', async () => {
    renderRoom([aVideo({ attachment: mov })], { served: [] })

    pressPlay()
    await screen.findByText('chat.videoUnplayable')

    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    const { error, context } = firstReport()
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toContain('video/quicktime')
    expect(error.message).not.toContain('secret-holiday')
    expect(context).toMatchObject({ area: 'video', operation: 'download' })
  })

  it('reports the reason of a download that finds no file: not_found', async () => {
    renderRoom([aVideo({ attachment: mov })], { served: [] })

    pressPlay()
    await screen.findByText('chat.videoUnplayable')

    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    expect(firstReport().context).toEqual({
      area: 'video',
      operation: 'download',
      cause: { errorClass: 'not_found' }
    })
  })

  it('reports the reason of a download that fails: request_failed', async () => {
    const repository = new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [aVideo({ attachment: mov })] }
    })
    repository.fetchAttachmentContent = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    renderInChatApp(
      <MessageItem
        roomId={ROOM}
        message={aVideo({ attachment: mov })}
        isFirstOfGroup
        isLastOfGroup
      />,
      repository
    )

    pressPlay()
    await screen.findByText('chat.videoUnplayable')

    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    expect(firstReport().context).toEqual({
      area: 'video',
      operation: 'download',
      cause: { errorClass: 'request_failed' }
    })
  })

  it('reports a failed download once per opening when the shared list then hands the viewer an equal attachment', async () => {
    const message = aVideo({ attachment: mov })
    const repository = new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
    const app = renderInChatApp(
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
      />,
      repository
    )
    let listed: () => void = () => undefined
    const shared = jest.fn(
      () =>
        new Promise<
          Awaited<ReturnType<typeof app.attachments.fetchSharedContent>>
        >(resolve => {
          listed = () => {
            resolve({
              media: [
                {
                  messageId: message.id,
                  attachment: { ...mov },
                  senderName: 'Alice',
                  sentAt: 2
                }
              ],
              links: [],
              files: []
            })
          }
        })
    )
    app.attachments.fetchSharedContent = shared

    pressPlay()
    await screen.findByText('chat.videoUnplayable')
    await waitFor(() => {
      expect(report).toHaveBeenCalledTimes(1)
    })
    listed()
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })

    expect(report).toHaveBeenCalledTimes(1)
  })

  it('does not report when only the stream fails and the file then plays', async () => {
    const video = aVideo({ attachment: mov })
    renderRoom([video], { streamed: [video] })

    pressPlay()
    await failVideos(STREAM)
    await viewerVideo('blob:video/quicktime')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })

    expect(screen.queryByText('chat.videoUnplayable')).toBeNull()
    expect(report).not.toHaveBeenCalled()
  })
})
