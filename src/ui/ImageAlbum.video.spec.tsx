/** @jest-environment jsdom */
// Need of 2026-12-15 (Bob, designer): images and videos picked together are
// grouped into one gallery. A video tile shows its poster with a play mark
// and opens the viewer, as a video message does (D525, D587).
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { ImageAlbum } from './ImageAlbum'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { name?: string }) =>
      params?.name ? `${key} ${params.name}` : key,
    lang: 'en'
  })
}))
jest.mock('./mediaWorker', () => ({
  ...jest.requireActual<object>('./mediaWorker'),
  canStreamMedia: () => false
}))

function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value')
  return value
}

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
const clip: Attachment = {
  kind: 'video',
  name: 'clip.mp4',
  mimeType: 'video/mp4',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: 13_000,
  hasThumbnail: true
}

const messages: Message[] = [
  aMessage({ id: '$i1', text: '', attachment: photo, sentAt: 1 }),
  aMessage({ id: '$v', text: '', attachment: clip, sentAt: 2 }),
  aMessage({
    id: '$i2',
    text: 'Our trip',
    attachment: { ...photo, name: 'snap.png' },
    sentAt: 3
  })
]

function renderMixedAlbum(): void {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: messages }
  })
  messages.forEach(message => {
    repository.attachmentContents.set(message.id, new Uint8Array([1, 2, 3]))
    if (message.attachment?.hasThumbnail) {
      repository.thumbnailContents.set(message.id, new Uint8Array([9]))
    }
  })
  renderInChatApp(
    <ImageAlbum
      roomId={ROOM}
      messages={messages}
      isFirstOfGroup
      isLastOfGroup
      actionsFor={() => undefined}
    />,
    repository
  )
}

describe('ImageAlbum, a video among the images', () => {
  it('draws every image and video as a tile of the one album', () => {
    renderMixedAlbum()

    expect(screen.getAllByTestId('album-tile')).toHaveLength(3)
    expect(screen.getByTestId('image-album').textContent).toContain('Our trip')
  })

  it('shows the video tile as its poster with a play mark', async () => {
    renderMixedAlbum()
    const tile = screen.getAllByTestId('album-tile')[1]
    if (!tile) throw new Error('missing tile')

    expect(
      within(tile).getByRole('button', {
        name: 'chat.videoPlayer.play clip.mp4'
      })
    ).toBeTruthy()
    await waitFor(() => {
      expect(within(tile).getByTestId('video-still').getAttribute('src')).toBe(
        'blob:image/jpeg'
      )
    })
  })

  it('shows the video tile as a dark box with its play mark while it has no poster', () => {
    stubMediaBrowser()
    const bare = aMessage({
      id: '$bare',
      text: '',
      attachment: { ...clip, hasThumbnail: false },
      sentAt: 2
    })
    renderInChatApp(
      <ImageAlbum
        roomId={ROOM}
        messages={[present(messages[0]), bare]}
        isFirstOfGroup
        isLastOfGroup
        actionsFor={() => undefined}
      />,
      new InMemoryChatRepository({
        rooms: [aRoom({ id: ROOM })],
        messages: { [ROOM]: [present(messages[0]), bare] }
      })
    )
    const tile = screen.getAllByTestId('album-tile')[1]
    if (!tile) throw new Error('missing tile')

    expect(within(tile).queryByTestId('video-still')).toBeNull()
    expect(
      within(tile).getByRole('button', {
        name: 'chat.videoPlayer.play clip.mp4'
      })
    ).toBeTruthy()
  })

  it('opens the viewer on the video, where it plays, at a press on its play mark', async () => {
    renderMixedAlbum()
    const tile = screen.getAllByTestId('album-tile')[1]
    if (!tile) throw new Error('missing tile')

    fireEvent.click(
      within(tile).getByRole('button', {
        name: 'chat.videoPlayer.play clip.mp4'
      })
    )

    const viewer = await screen.findByTestId('image-viewer')
    await waitFor(() => {
      expect(viewer.querySelector('video')?.getAttribute('src')).toBe(
        'blob:video/mp4'
      )
    })
  })

  it('opens the viewer at a press on the poster too', async () => {
    renderMixedAlbum()
    const still = await screen.findByTestId('video-still')

    fireEvent.click(still)

    expect(await screen.findByTestId('image-viewer')).toBeTruthy()
  })

  it('keeps the place of its message for a link, as on any tile', () => {
    renderMixedAlbum()

    expect(document.getElementById('message-$v')).toBeTruthy()
  })
})
