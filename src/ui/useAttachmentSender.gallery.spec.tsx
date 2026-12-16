/** @jest-environment jsdom */
// Need of 2026-12-15 (Bob, designer): « when you send a bunch of photos with a
// caption they show up in the chat one by one as separate messages and only at
// the end they get grouped into a gallery. [...] As soon as the user hits Send,
// one message with the caption and the full gallery appears right away, built
// from small local previews, with a loader on each file while it uploads. When
// all files are uploaded the message is actually sent and the recipient just
// gets one ready gallery. » And: images and videos picked together make one
// gallery.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { useAttachmentSender } from './useAttachmentSender'

type UploadResult =
  | { ok: true; uploaded: { name: string } }
  | { ok: false; error: string; maxSize?: number }
interface UploadCall {
  name: string
  uploadId: string | undefined
  onProgress: (progress: { loaded: number; total: number }) => void
  file: { caption?: string; batch?: string }
  finish: (result?: UploadResult) => void
}

const mockUpload = jest.fn()
const mockSendUploaded = jest.fn()
const mockSendAttachment = jest.fn()
const mockCancel = jest.fn()
const mockReport = jest.fn()
let uploads: UploadCall[] = []

jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      attachments: {
        uploadAttachment: (...args: unknown[]): unknown => mockUpload(...args),
        sendUploadedAttachments: (...args: unknown[]): unknown =>
          mockSendUploaded(...args),
        sendAttachment: (...args: unknown[]): unknown =>
          mockSendAttachment(...args),
        cancelAttachment: (...args: unknown[]): unknown => mockCancel(...args)
      }
    },
    accountKey: 'account'
  })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { name?: string }) =>
      key === 'common.send'
        ? 'Send'
        : params?.name
          ? `${key} ${params.name}`
          : key,
    lang: 'en'
  })
}))
jest.mock('./useMemberSuggestions', () => ({
  useMemberSuggestions: () => () => []
}))

const PHOTO = new File(['x'], 'photo.png', { type: 'image/png' })
const SNAP = new File(['x'], 'snap.png', { type: 'image/png' })
const CLIP = new File(['x'], 'clip.mp4', { type: 'video/mp4' })

let threadId: string | null = null
let replyId: string | null = null
const clearReply = jest.fn()
const revokeObjectURL = jest.fn()

function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value')
  return value
}

let queryClient: QueryClient

function Host(): ReactElement {
  const composerFocus = useRef<(() => void) | null>(null)
  const hook = useAttachmentSender(
    '!room',
    threadId,
    mockReport,
    replyId === null ? undefined : { id: replyId, clear: clearReply },
    composerFocus
  )
  return (
    <>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={(text, picked) => {
          hook.confirm(text, picked)
        }}
        onAttach={file => {
          hook.send([file])
        }}
        attachments={hook.composerAttachments}
        focusRef={composerFocus}
      />
      {hook.outgoing}
    </>
  )
}

function renderHost(): void {
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <Host />
    </QueryClientProvider>
  )
}

function pick(...files: File[]): void {
  fireEvent.change(screen.getByTestId('composer-file'), { target: { files } })
}

function typeInto(value: string): void {
  const field = screen.getByRole('textbox', { name: 'Message' })
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

/** Picks the files together and sends them with `caption`. */
async function sendTogether(files: File[], caption = ''): Promise<void> {
  renderHost()
  if (caption) typeInto(caption)
  pick(...files)
  await waitFor(() => {
    expect(screen.getAllByTestId('composer-attachment')).toHaveLength(
      files.length
    )
  })
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  })
}

/** The upload of that file, once it has started. */
async function uploadOf(name: string): Promise<UploadCall> {
  return waitFor(() => {
    const call = uploads.find(each => each.name === name)
    if (!call) throw new Error(`${name} is not uploading`)
    return call
  })
}

/** Ends the upload of that file, ok unless told otherwise. */
async function finish(name: string, result?: UploadResult): Promise<void> {
  const call = await uploadOf(name)
  await act(async () => {
    call.finish(result)
    await Promise.resolve()
  })
}

/** Ends the nth upload of that file (1 = the first), ok unless told otherwise. */
async function finishAttempt(
  name: string,
  attempt: number,
  result?: UploadResult
): Promise<void> {
  const call = await waitFor(() => {
    const found = uploads.filter(each => each.name === name)[attempt - 1]
    if (!found)
      throw new Error(`${name} did not upload ${String(attempt)} times`)
    return found
  })
  await act(async () => {
    call.finish(result)
    await Promise.resolve()
  })
}

const album = (): HTMLElement => screen.getByTestId('outgoing-album')
const tiles = (): HTMLElement[] =>
  within(album()).getAllByTestId('outgoing-album-tile')

describe('useAttachmentSender, a gallery goes up as one message', () => {
  beforeEach(() => {
    queryClient = new QueryClient()
    uploads = []
    threadId = null
    replyId = null
    clearReply.mockClear()
    mockUpload.mockReset()
    mockSendUploaded.mockReset().mockResolvedValue({ ok: true })
    mockSendAttachment.mockReset().mockResolvedValue({ ok: true })
    mockCancel.mockReset()
    mockReport.mockClear()
    // Each upload waits for the test to end it
    mockUpload.mockImplementation(
      (
        _room: string,
        file: { name: string; caption?: string; batch?: string },
        options: {
          uploadId?: string
          onProgress: UploadCall['onProgress']
        }
      ) =>
        new Promise<UploadResult>(resolve => {
          uploads.push({
            name: file.name,
            uploadId: options.uploadId,
            onProgress: options.onProgress,
            file,
            finish: result => {
              resolve(result ?? { ok: true, uploaded: { name: file.name } })
            }
          })
        })
    )
    Object.defineProperty(File.prototype, 'arrayBuffer', {
      configurable: true,
      value: () => Promise.resolve(new ArrayBuffer(1))
    })
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    })
    URL.createObjectURL = jest.fn(() => 'blob:x')
    URL.revokeObjectURL = revokeObjectURL
  })

  describe('while it uploads', () => {
    it('shows at once one album with the caption under it, not one bubble per file', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')

      expect(tiles()).toHaveLength(3)
      expect(within(album()).getByText('Our trip')).toBeTruthy()
      expect(screen.queryAllByTestId('outgoing-attachment')).toHaveLength(0)
    })

    it('shows images and videos picked together in the same album, in the order picked', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])

      expect(tiles().map(tile => tile.getAttribute('data-kind'))).toEqual([
        'image',
        'video',
        'image'
      ])
    })

    it('draws an image from its local preview', async () => {
      await sendTogether([PHOTO, SNAP])

      const [first] = tiles()
      expect(
        within(present(first))
          .getByRole('img', { name: 'photo.png' })
          .getAttribute('src')
      ).toBe('blob:x')
    })

    it('puts a loader on each file while it uploads', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])

      for (const tile of tiles()) {
        expect(within(tile).getByRole('progressbar')).toBeTruthy()
      }
    })

    it('shows the progress of a file on its own tile only', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])
      const first = await uploadOf('photo.png')

      act(() => {
        first.onProgress({ loaded: 40, total: 100 })
      })

      const [one, two, three] = tiles() as [
        HTMLElement,
        HTMLElement,
        HTMLElement
      ]
      expect(
        within(one).getByRole('progressbar').getAttribute('aria-valuenow')
      ).toBe('40')
      expect(
        within(two).getByRole('progressbar').getAttribute('aria-valuenow')
      ).not.toBe('40')
      expect(
        within(three).getByRole('progressbar').getAttribute('aria-valuenow')
      ).not.toBe('40')
    })

    it('takes the loader off a file once it is up, the others keep theirs', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])

      await finish('photo.png')

      const [one, two] = tiles() as [HTMLElement, HTMLElement]
      expect(within(one).queryByRole('progressbar')).toBeNull()
      expect(within(two).getByRole('progressbar')).toBeTruthy()
    })

    it('empties the composer at once, as for any send', async () => {
      await sendTogether([PHOTO, SNAP], 'Our trip')

      expect(screen.queryByTestId('composer-attachment')).toBeNull()
    })
  })

  describe('what the recipient gets', () => {
    it('sends no message before every file is uploaded', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')

      await finish('photo.png')
      await finish('clip.mp4')

      expect(mockSendUploaded).not.toHaveBeenCalled()
      expect(mockSendAttachment).not.toHaveBeenCalled()
    })

    it('sends them all at once when the last is up, in the order picked, the caption on the last', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')

      await finish('photo.png')
      await finish('clip.mp4')
      await finish('snap.png')

      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledTimes(1)
      })
      expect(mockSendUploaded).toHaveBeenCalledWith(
        '!room',
        [{ name: 'photo.png' }, { name: 'clip.mp4' }, { name: 'snap.png' }],
        expect.objectContaining({
          threadId: null,
          replyToId: null,
          caption: 'Our trip'
        })
      )
      // The caption goes with the send, never baked into an upload
      expect(uploads.map(call => call.file.caption ?? '')).toEqual(['', '', ''])
      expect(new Set(uploads.map(call => call.file.batch)).size).toBe(1)
    })

    it('answers the reply in progress with the first file, and sends into the thread', async () => {
      replyId = '$quoted'
      threadId = '$root'
      await sendTogether([PHOTO, SNAP])

      await finish('photo.png')
      await finish('snap.png')

      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledWith(
          '!room',
          expect.anything(),
          expect.objectContaining({ threadId: '$root', replyToId: '$quoted' })
        )
      })
      expect(clearReply).toHaveBeenCalledTimes(1)
    })

    it('sends the caption with the new last file when the captioned last one is discarded after it failed', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')
      await finish('photo.png')
      await finish('clip.mp4')
      await finish('snap.png', { ok: false, error: 'connection_failed' })
      const [, , failed] = tiles() as [HTMLElement, HTMLElement, HTMLElement]

      fireEvent.click(
        within(failed).getByRole('button', { name: 'chat.discard' })
      )

      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledTimes(1)
      })
      expect(mockSendUploaded).toHaveBeenCalledWith(
        '!room',
        [{ name: 'photo.png' }, { name: 'clip.mp4' }],
        expect.objectContaining({ caption: 'Our trip' })
      )
    })

    it('sends nothing when the user stops every file', async () => {
      await sendTogether([PHOTO, SNAP])

      for (const tile of tiles()) {
        fireEvent.click(
          within(tile).getByRole('button', { name: 'common.cancel' })
        )
      }

      expect(mockSendUploaded).not.toHaveBeenCalled()
      expect(screen.queryByTestId('outgoing-album')).toBeNull()
    })
  })

  describe('no jump between the album going up and the album arrived', () => {
    it('keeps the album until the view of the room holds the whole gallery', async () => {
      let refreshed: () => void = () => undefined
      const invalidate = jest
        .spyOn(queryClient, 'invalidateQueries')
        .mockImplementation(
          () =>
            new Promise<void>(resolve => {
              refreshed = resolve
            })
        )
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')
      await finish('photo.png')
      await finish('clip.mp4')
      await finish('snap.png')

      await waitFor(() => {
        expect(invalidate).toHaveBeenCalledWith({
          queryKey: ['chat-view', 'account', '!room']
        })
      })
      expect(screen.getByTestId('outgoing-album')).toBeTruthy()
      expect(tiles()).toHaveLength(3)
      await act(async () => {
        refreshed()
        await Promise.resolve()
      })

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
    })

    it('reads the view of the room once for the gallery, never between its files', async () => {
      const invalidate = jest
        .spyOn(queryClient, 'invalidateQueries')
        .mockResolvedValue()
      await sendTogether([PHOTO, CLIP, SNAP])

      await finish('photo.png')
      await finish('clip.mp4')
      expect(invalidate).not.toHaveBeenCalled()
      await finish('snap.png')

      await waitFor(() => {
        expect(invalidate).toHaveBeenCalledTimes(1)
      })
    })

    it('frees the local previews once the gallery arrived', async () => {
      await sendTogether([PHOTO, SNAP])
      await finish('photo.png')
      await finish('snap.png')

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
      expect(revokeObjectURL).toHaveBeenCalledTimes(2)
    })
  })

  describe('a file that fails', () => {
    it('shows the failure on its own tile, with a way to try again and a way to drop it', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])

      await finish('clip.mp4', { ok: false, error: 'connection_failed' })

      const [one, two] = tiles() as [HTMLElement, HTMLElement]
      expect(within(two).getByTestId('outgoing-failed')).toBeTruthy()
      expect(
        within(two).getByRole('button', { name: 'common.retry' })
      ).toBeTruthy()
      expect(
        within(two).getByRole('button', { name: 'chat.discard' })
      ).toBeTruthy()
      expect(within(one).queryByTestId('outgoing-failed')).toBeNull()
      expect(mockReport).toHaveBeenCalledWith(expect.any(String))
    })

    it('sends nothing while a file waits as failed, the others being up', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])

      await finish('photo.png')
      await finish('snap.png')
      await finish('clip.mp4', { ok: false, error: 'connection_failed' })

      expect(mockSendUploaded).not.toHaveBeenCalled()
      expect(tiles()).toHaveLength(3)
    })

    it('sends the whole gallery, in the order picked, once the failed file went up at the retry', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')
      await finish('photo.png')
      await finish('clip.mp4', { ok: false, error: 'connection_failed' })
      const [, failed] = tiles() as [HTMLElement, HTMLElement]
      const before = uploads.length

      fireEvent.click(
        within(failed).getByRole('button', { name: 'common.retry' })
      )
      await waitFor(() => {
        expect(uploads.length).toBeGreaterThan(before)
      })
      expect(mockReport).toHaveBeenLastCalledWith(null)
      uploads
        .filter(call => call.name === 'clip.mp4')
        .at(-1)
        ?.finish()
      await finish('snap.png')

      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledTimes(1)
      })
      const sent = (
        mockSendUploaded.mock.calls[0] as [string, { name: string }[]]
      )[1]
      expect(sent.map(each => each.name)).toEqual([
        'photo.png',
        'clip.mp4',
        'snap.png'
      ])
    })

    it('drops a failed file from the gallery at « discard »: the others go without it', async () => {
      await sendTogether([PHOTO, CLIP, SNAP])
      await finish('photo.png')
      await finish('snap.png')
      await finish('clip.mp4', { ok: false, error: 'connection_failed' })
      const [, failed] = tiles() as [HTMLElement, HTMLElement]

      fireEvent.click(
        within(failed).getByRole('button', { name: 'chat.discard' })
      )

      expect(tiles()).toHaveLength(2)
      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledWith(
          '!room',
          [{ name: 'photo.png' }, { name: 'snap.png' }],
          expect.anything()
        )
      })
    })

    it('stops a file going up from its tile, which leaves the album', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')
      const call = await uploadOf('photo.png')
      const [first] = tiles() as [HTMLElement]

      fireEvent.click(
        within(first).getByRole('button', { name: 'common.cancel' })
      )

      expect(mockCancel).toHaveBeenCalledWith(call.uploadId)
      expect(tiles()).toHaveLength(2)
    })
  })

  describe('the messages fail to go once every file is up', () => {
    async function allUp(): Promise<void> {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')
      await finish('photo.png')
      await finish('clip.mp4')
      await finish('snap.png')
    }

    it('uploads the files again, then sends, when the room turned encrypted meanwhile', async () => {
      mockSendUploaded.mockResolvedValueOnce({
        ok: false,
        error: 'room_encryption_changed'
      })
      await allUp()

      await finishAttempt('photo.png', 2)
      await finishAttempt('clip.mp4', 2)
      await finishAttempt('snap.png', 2)

      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledTimes(2)
      })
      expect(uploads).toHaveLength(6)
      expect(mockSendUploaded).toHaveBeenLastCalledWith(
        '!room',
        [{ name: 'photo.png' }, { name: 'clip.mp4' }, { name: 'snap.png' }],
        expect.objectContaining({ caption: 'Our trip' })
      )
    })

    it('shows the tiles loading again while the files go up again, nothing failed', async () => {
      mockSendUploaded.mockResolvedValueOnce({
        ok: false,
        error: 'room_encryption_changed'
      })
      await allUp()

      await waitFor(() => {
        expect(uploads).toHaveLength(6)
      })
      for (const tile of tiles()) {
        expect(within(tile).getByRole('progressbar')).toBeTruthy()
      }
      expect(screen.queryAllByTestId('outgoing-failed')).toHaveLength(0)
    })

    it('shows a failed tile, with its words, for any other failure', async () => {
      mockSendUploaded.mockResolvedValueOnce({
        ok: false,
        error: 'connection_failed'
      })
      await allUp()

      await waitFor(() => {
        expect(screen.getAllByTestId('outgoing-failed').length).toBeGreaterThan(
          0
        )
      })
      expect(mockReport).toHaveBeenCalledWith(expect.any(String))
      expect(tiles()).toHaveLength(3)
      expect(uploads).toHaveLength(3)
    })

    it('sends again, without uploading again, at « retry »', async () => {
      mockSendUploaded.mockResolvedValueOnce({
        ok: false,
        error: 'connection_failed'
      })
      await allUp()
      const [retry] = await screen.findAllByRole('button', {
        name: 'common.retry'
      })

      fireEvent.click(present(retry))

      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledTimes(2)
      })
      expect(uploads).toHaveLength(3)
      expect(mockSendUploaded).toHaveBeenLastCalledWith(
        '!room',
        [{ name: 'photo.png' }, { name: 'clip.mp4' }, { name: 'snap.png' }],
        expect.objectContaining({ caption: 'Our trip' })
      )
      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
    })
  })

  describe('a file refused before it goes up', () => {
    it.each([
      ['too_large', { maxSize: 2 }, 'chat.tooLarge'],
      ['empty_file', {}, 'chat.sendFailed']
    ])(
      'drops its tile and says why (%s); the others go, the caption on the last one sent',
      async (error, extra, words) => {
        await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')

        await finish('photo.png')
        await finish('clip.mp4')
        await finish('snap.png', { ok: false, error, ...extra })

        expect(mockReport).toHaveBeenCalledWith(expect.stringContaining(words))
        await waitFor(() => {
          expect(mockSendUploaded).toHaveBeenCalledTimes(1)
        })
        expect(mockSendUploaded).toHaveBeenCalledWith(
          '!room',
          [{ name: 'photo.png' }, { name: 'clip.mp4' }],
          expect.objectContaining({ caption: 'Our trip' })
        )
      }
    )
  })

  describe('a file stopped while it goes up', () => {
    it('leaves the album and the others go, with the caption', async () => {
      await sendTogether([PHOTO, CLIP, SNAP], 'Our trip')
      const call = await uploadOf('photo.png')
      const [first] = tiles() as [HTMLElement]

      fireEvent.click(
        within(first).getByRole('button', { name: 'common.cancel' })
      )
      await finish('clip.mp4')
      await finish('snap.png')

      expect(mockCancel).toHaveBeenCalledWith(call.uploadId)
      await waitFor(() => {
        expect(mockSendUploaded).toHaveBeenCalledWith(
          '!room',
          [{ name: 'clip.mp4' }, { name: 'snap.png' }],
          expect.objectContaining({ caption: 'Our trip' })
        )
      })
    })
  })

  describe('the end of an album, whatever goes wrong', () => {
    it('names the last file in the words of a send refused for its size', async () => {
      mockSendUploaded.mockResolvedValueOnce({ ok: false, error: 'too_large' })
      await sendTogether([PHOTO, SNAP])
      await finish('photo.png')
      await finish('snap.png')

      await waitFor(() => {
        expect(mockReport).toHaveBeenCalledWith('chat.tooLargeNoLimit snap.png')
      })
    })

    it('still reports a failed send when the last file has no name', async () => {
      const unnamed = new File(['x'], '', { type: 'image/png' })
      mockSendUploaded.mockResolvedValueOnce({ ok: false, error: 'too_large' })
      await sendTogether([PHOTO, unnamed])
      await finish('photo.png')
      await finish('')

      await waitFor(() => {
        expect(mockReport).toHaveBeenCalledWith('chat.tooLargeNoLimit')
      })
      expect(tiles()).toHaveLength(2)
    })

    it('makes the album disappear when every file is refused', async () => {
      await sendTogether([PHOTO, SNAP], 'Our trip')
      await finish('photo.png', { ok: false, error: 'too_large', maxSize: 2 })
      await finish('snap.png', { ok: false, error: 'empty_file' })

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
      expect(mockSendUploaded).not.toHaveBeenCalled()
    })

    it('makes the album disappear when the user discards its last failed file', async () => {
      await sendTogether([PHOTO, SNAP])
      await finish('photo.png', { ok: false, error: 'connection_failed' })
      await finish('snap.png', { ok: false, error: 'connection_failed' })

      for (let left = 2; left > 0; left--) {
        const [first] = tiles() as [HTMLElement]
        fireEvent.click(
          within(first).getByRole('button', { name: 'chat.discard' })
        )
      }

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
      expect(mockSendUploaded).not.toHaveBeenCalled()
    })

    it('makes the album disappear when the user stops its last file', async () => {
      await sendTogether([PHOTO, SNAP])
      await uploadOf('photo.png')
      await uploadOf('snap.png')
      for (let left = 2; left > 0; left--) {
        const [first] = tiles() as [HTMLElement]
        fireEvent.click(
          within(first).getByRole('button', { name: 'common.cancel' })
        )
      }

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
      expect(mockSendUploaded).not.toHaveBeenCalled()
    })

    it('lets the album be sent again after a failed send: no tile stays sending, then it goes', async () => {
      mockSendUploaded
        .mockResolvedValueOnce({ ok: false, error: 'connection_failed' })
        .mockResolvedValueOnce({ ok: false, error: 'connection_failed' })
      await sendTogether([PHOTO, SNAP])
      await finish('photo.png')
      await finish('snap.png')

      for (const attempt of [2, 3]) {
        const [retry] = await screen.findAllByRole('button', {
          name: 'common.retry'
        })
        fireEvent.click(present(retry))
        await waitFor(() => {
          expect(mockSendUploaded).toHaveBeenCalledTimes(attempt)
        })
      }

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
      expect(uploads).toHaveLength(2)
    })

    it('sends the gallery once, however the uploads end', async () => {
      await sendTogether([PHOTO, SNAP])
      await finish('photo.png')
      await finish('snap.png')

      await waitFor(() => {
        expect(screen.queryByTestId('outgoing-album')).toBeNull()
      })
      expect(mockSendUploaded).toHaveBeenCalledTimes(1)
    })
  })

  describe('what stays as it was', () => {
    it('shows a single image as its own bubble, sent as before', async () => {
      mockSendAttachment.mockResolvedValue({ ok: true })
      await sendTogether([PHOTO], 'Look')

      await waitFor(() => {
        expect(mockSendAttachment).toHaveBeenCalledTimes(1)
      })
      expect(screen.queryByTestId('outgoing-album')).toBeNull()
      expect(mockUpload).not.toHaveBeenCalled()
    })
  })
})
