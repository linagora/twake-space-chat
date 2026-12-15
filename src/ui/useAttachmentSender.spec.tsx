/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { useAttachmentSender } from './useAttachmentSender'

const attachments: { sendAttachment?: jest.Mock } = {}
const mockTrack = jest.fn()
const mockCancel = jest.fn()
const mockReport = jest.fn()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: mockTrack },
      attachments: { cancelAttachment: mockCancel, ...attachments }
    },
    accountKey: 'account'
  })
}))
// Labels with the name of the file: `chat.removeAttachment` and
// `chat.openAttachment` take `{ name }`
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { name?: string; limit?: string }) =>
      key === 'common.send'
        ? 'Send'
        : key === 'common.close'
          ? 'Close'
          : params?.name
            ? `${key} ${params.name}${params.limit ? ` ${params.limit}` : ''}`
            : key,
    lang: 'en'
  })
}))
jest.mock('./useMemberSuggestions', () => ({
  useMemberSuggestions: () => () => []
}))

let revokeObjectURL: jest.Mock

interface Sent {
  name: string
  caption: string
  batch: string
}

const clearReply = jest.fn()
let threadId: string | null = null
let sender: ReturnType<typeof useAttachmentSender> | undefined
let replyId: string | null = null
// Where the pane says the focus goes back to: its composer, or nowhere yet
let focusTarget: 'composer' | 'none' | 'unset' = 'composer'

/**
 * What the panes do with the hook: the strip goes to the composer, and the
 * composer sends the files with its own text as the caption.
 */
function Host(): ReactElement {
  const composerFocus = useRef<(() => void) | null>(null)
  const hook = useAttachmentSender(
    '!room',
    threadId,
    mockReport,
    replyId === null ? undefined : { id: replyId, clear: clearReply },
    focusTarget === 'composer'
      ? composerFocus
      : focusTarget === 'unset'
        ? { current: null }
        : undefined
  )
  sender = hook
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
      {hook.viewer}
      {hook.outgoing}
    </>
  )
}

const NOTE = new File(['x'], 'note.txt', { type: 'text/plain' })
const PHOTO = new File(['x'], 'photo.png', { type: 'image/png' })
const SNAP = new File(['x'], 'snap.png', { type: 'image/png' })
const CLIP = new File(['x'], 'clip.mp4', { type: 'video/mp4' })

function pick(...files: File[]): void {
  fireEvent.change(screen.getByTestId('composer-file'), {
    target: { files }
  })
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

const send = (): void => {
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  })
}

let queryClient: QueryClient

function renderHost(): void {
  renderWithTheme(
    <QueryClientProvider client={queryClient}>
      <Host />
    </QueryClientProvider>
  )
}

function nth<T>(items: T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new Error(`no item at ${String(index)}`)
  return item
}

describe('useAttachmentSender, files in the composer', () => {
  beforeEach(() => {
    queryClient = new QueryClient()
    attachments.sendAttachment = jest.fn().mockResolvedValue({ ok: true })
    threadId = null
    replyId = null
    clearReply.mockClear()
    mockTrack.mockClear()
    mockCancel.mockClear()
    mockReport.mockClear()
    // jsdom has no File.arrayBuffer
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
    revokeObjectURL = jest.fn()
    URL.revokeObjectURL = revokeObjectURL
  })

  it('opens no dialog: a picked file waits as a tile above the field, unsent', async () => {
    renderHost()

    pick(NOTE)

    const tile = await screen.findByTestId('composer-attachment')
    expect(tile.textContent).toContain('note.txt')
    expect(screen.queryByTestId('attachment-dialog')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(attachments.sendAttachment).not.toHaveBeenCalled()
  })

  it('keeps the text already typed in the field when a file is added', async () => {
    renderHost()
    typeInto('Our new office')

    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Our new office'
    )
  })

  it('shows a tile for each file added, in order', async () => {
    renderHost()

    pick(PHOTO)
    pick(NOTE)

    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attachment')).toHaveLength(2)
    })
    const [first, second] = screen.getAllByTestId('composer-attachment')
    expect(first?.textContent).toContain('photo.png')
    expect(second?.textContent).toContain('note.txt')
  })

  it('sends the text of the composer as the caption of the file', async () => {
    renderHost()
    typeInto('Our new office')
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    send()

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledTimes(1)
    })
    expect(attachments.sendAttachment).toHaveBeenCalledWith(
      '!room',
      expect.objectContaining({
        name: 'photo.png',
        mimeType: 'image/png',
        caption: 'Our new office'
      }),
      expect.objectContaining({ threadId: null, replyToId: null })
    )
  })

  it('keeps the people picked after @ as the mentions of the caption (#1157)', async () => {
    renderHost()
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    act(() => {
      sender?.confirm('Hello Ada Lovelace', [
        { id: '@ada:x', label: 'Ada Lovelace' }
      ])
    })

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledTimes(1)
    })
    expect(attachments.sendAttachment).toHaveBeenCalledWith(
      '!room',
      expect.objectContaining({
        caption: 'Hello Ada Lovelace',
        captionMentions: [{ userId: '@ada:x', name: 'Ada Lovelace' }]
      }),
      expect.anything()
    )
  })

  it('sends a file with no caption when the field is empty', async () => {
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    send()

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalled()
    })
    expect(attachments.sendAttachment).toHaveBeenCalledWith(
      '!room',
      expect.objectContaining({ name: 'note.txt', caption: '' }),
      expect.anything()
    )
  })

  it('puts the caption on the last file only, so the images stay one album (D89)', async () => {
    const uploadAttachment = jest.fn((_room: string, file: { name: string }) =>
      Promise.resolve({ ok: true, uploaded: { name: file.name } })
    )
    const sendUploadedAttachments = jest.fn().mockResolvedValue({ ok: true })
    Object.assign(attachments, { uploadAttachment, sendUploadedAttachments })
    renderHost()
    typeInto('Trip')
    pick(PHOTO)
    pick(SNAP)
    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attachment')).toHaveLength(2)
    })

    send()

    await waitFor(() => {
      expect(sendUploadedAttachments).toHaveBeenCalledTimes(1)
    })
    expect(attachments.sendAttachment).not.toHaveBeenCalled()
    expect(sendUploadedAttachments).toHaveBeenCalledWith(
      '!room',
      [{ name: 'photo.png' }, { name: 'snap.png' }],
      expect.objectContaining({ caption: 'Trip' })
    )
    // One album: the files go up under one batch
    const uploads = uploadAttachment.mock.calls.map(
      ([, file]) => file as { name: string; batch?: string; caption?: string }
    )
    expect(uploads.map(file => file.name)).toEqual(['photo.png', 'snap.png'])
    expect(uploads[0]?.batch).toBeTruthy()
    expect(uploads[0]?.batch).toBe(uploads[1]?.batch)
    expect(uploads.map(file => file.caption || '')).toEqual(['', ''])
  })

  it('answers the reply in progress with the first file, then ends the reply', async () => {
    replyId = '$quoted'
    renderHost()
    pick(PHOTO)
    pick(NOTE)
    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attachment')).toHaveLength(2)
    })
    // The reply is kept while the file waits
    expect(clearReply).not.toHaveBeenCalled()

    send()

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledTimes(2)
    })
    const calls = attachments.sendAttachment?.mock.calls as [
      unknown,
      unknown,
      { replyToId: string | null }
    ][]
    expect(calls[0]?.[2].replyToId).toBe('$quoted')
    expect(calls[1]?.[2].replyToId).toBeNull()
    expect(clearReply).toHaveBeenCalledTimes(1)
  })

  it('sends into the thread when the composer is the thread', async () => {
    threadId = '$root'
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    send()

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledWith(
        '!room',
        expect.anything(),
        expect.objectContaining({ threadId: '$root' })
      )
    })
  })

  it('removes a file with its cross: the tile goes, nothing is sent, the text stays', async () => {
    renderHost()
    typeInto('Draft')
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.removeAttachment note.txt' })
    )

    expect(screen.queryByTestId('composer-attachment')).toBeNull()
    expect(attachments.sendAttachment).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Draft'
    )
  })

  it('releases the local preview of an image removed', async () => {
    renderHost()
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.removeAttachment photo.png' })
    )

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:x')
  })

  it('removes one file and keeps the others', async () => {
    renderHost()
    pick(PHOTO)
    pick(NOTE)
    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attachment')).toHaveLength(2)
    })

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.removeAttachment photo.png' })
    )
    send()

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledTimes(1)
    })
    expect(attachments.sendAttachment).toHaveBeenCalledWith(
      '!room',
      expect.objectContaining({ name: 'note.txt' }),
      expect.anything()
    )
  })

  it('puts the focus back on the message field once a file is removed', async () => {
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    act(() => {
      fireEvent.click(
        screen.getByRole('button', { name: 'chat.removeAttachment note.txt' })
      )
    })

    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Message' })
    )
  })

  it('empties the strip once the files are sent', async () => {
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    send()

    expect(screen.queryByTestId('composer-attachment')).toBeNull()
  })

  it('opens an image in the viewer, alone and from its local file, and closes it', async () => {
    renderHost()
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.openAttachment photo.png' })
    )

    const viewer = screen.getByTestId('image-viewer')
    expect(within(viewer).getByRole('img').getAttribute('src')).toBe('blob:x')
    expect(
      within(viewer).queryByRole('button', { name: /next|previous/i })
    ).toBeNull()
    // Nothing went out by looking
    expect(attachments.sendAttachment).not.toHaveBeenCalled()

    fireEvent.click(within(viewer).getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('image-viewer')).toBeNull()
    // The file still waits
    expect(screen.getByTestId('composer-attachment')).toBeTruthy()
  })

  it('opens a video in the viewer, played from its local file', async () => {
    renderHost()
    pick(CLIP)
    await screen.findByTestId('composer-attachment')

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.openAttachment clip.mp4' })
    )

    const viewer = screen.getByTestId('image-viewer')
    expect(viewer.querySelector('video')?.getAttribute('src')).toBe('blob:x')
  })

  it('opens no viewer for a file that is neither an image nor a video', async () => {
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    expect(
      screen.queryByRole('button', { name: 'chat.openAttachment note.txt' })
    ).toBeNull()
    expect(screen.queryByTestId('image-viewer')).toBeNull()
  })

  it("keeps the file's bubble until the room's view holds its message (D513)", async () => {
    let refreshed: () => void = () => undefined
    const invalidate = jest
      .spyOn(queryClient, 'invalidateQueries')
      .mockImplementation(
        () =>
          new Promise<void>(resolve => {
            refreshed = resolve
          })
      )
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    send()

    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ['chat-view', 'account', '!room']
      })
    })
    expect(screen.getByTestId('outgoing-attachment')).toBeTruthy()
    await act(async () => {
      refreshed()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
    })
  })

  it('opens a video known only by its extension (.mov, no type) in the viewer', async () => {
    renderHost()
    pick(new File(['x'], 'movie.mov', { type: '' }))
    await screen.findByTestId('composer-attachment')

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.openAttachment movie.mov' })
    )

    expect(
      screen.getByTestId('image-viewer').querySelector('video')
    ).toBeTruthy()
  })

  it('shows an SVG as a picture that opens in the viewer', async () => {
    renderHost()
    pick(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))
    await screen.findByTestId('composer-attachment')

    expect(
      within(screen.getByTestId('composer-attachment'))
        .getByRole('img')
        .getAttribute('src')
    ).toBe('blob:x')
    expect(
      screen.getByRole('button', { name: 'chat.openAttachment logo.svg' })
    ).toBeTruthy()
  })

  it('does nothing when the composer sends with no file waiting', () => {
    replyId = '$quoted'
    renderHost()

    act(() => {
      sender?.confirm('hello', [])
    })

    expect(attachments.sendAttachment).not.toHaveBeenCalled()
    expect(clearReply).not.toHaveBeenCalled()
    expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
  })

  it('tells the analytics a waiting file was taken out', async () => {
    renderHost()
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    fireEvent.click(
      screen.getByRole('button', { name: 'chat.removeAttachment note.txt' })
    )

    expect(mockTrack).toHaveBeenCalledWith({
      name: 'attachment_discarded',
      roomId: '!room',
      input: 'pointer'
    })
  })
})

interface Upload {
  uploadId: string
  onProgress: (p: { loaded: number; total: number }) => void
  finish: (result: unknown) => void
}

/** Uploads that stay open until the test finishes them. */
function holdUploads(): Upload[] {
  const uploads: Upload[] = []
  attachments.sendAttachment = jest.fn(
    (
      _room: string,
      _file: unknown,
      options: {
        uploadId: string
        onProgress: Upload['onProgress']
      }
    ) =>
      new Promise(resolve => {
        uploads.push({
          uploadId: options.uploadId,
          onProgress: options.onProgress,
          finish: resolve
        })
      })
  )
  return uploads
}

async function sendFiles(...files: File[]): Promise<void> {
  pick(...files)
  await waitFor(() => {
    expect(screen.getAllByTestId('composer-attachment')).toHaveLength(
      files.length
    )
  })
  send()
}

describe('useAttachmentSender, files going up', () => {
  beforeEach(() => {
    queryClient = new QueryClient()
    threadId = null
    replyId = null
    clearReply.mockClear()
    mockTrack.mockClear()
    mockCancel.mockClear()
    mockReport.mockClear()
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
    revokeObjectURL = jest.fn()
    URL.revokeObjectURL = revokeObjectURL
  })

  it('shows the share of the file already up, rounded to the nearest percent', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE)
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    act(() => {
      nth(uploads, 0).onProgress({ loaded: 2, total: 3 })
    })

    expect(screen.getByText('67%')).toBeTruthy()
    expect(
      screen.getByTestId('outgoing-progress').getAttribute('aria-valuenow')
    ).toBe('67')
    expect(sender?.progress).toBe(67)
    expect(sender?.isSending).toBe(true)
  })

  it('shows no percentage while the size is unknown (total 0)', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE)
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    act(() => {
      nth(uploads, 0).onProgress({ loaded: 0, total: 0 })
    })

    expect(screen.queryByText(/%/)).toBeNull()
    expect(
      screen.getByTestId('outgoing-progress').getAttribute('aria-valuenow')
    ).toBeNull()
    expect(sender?.progress).toBeNull()
  })

  it('gives the progress to the file going up, not to those waiting their turn', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE, new File(['y'], 'other.txt', { type: 'text/plain' }))
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    act(() => {
      nth(uploads, 0).onProgress({ loaded: 1, total: 2 })
    })

    const rings = screen.getAllByTestId('outgoing-progress')
    expect(rings).toHaveLength(2)
    expect(nth(rings, 0).getAttribute('aria-valuenow')).toBe('50')
    expect(nth(rings, 1).getAttribute('aria-valuenow')).toBeNull()
  })

  it('sends the files one after the other', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE, new File(['y'], 'other.txt', { type: 'text/plain' }))
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    await act(async () => {
      nth(uploads, 0).finish({ ok: true })
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(uploads).toHaveLength(2)
    })
  })

  it('stops a file going up: the upload is cancelled and its bubble goes', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE)
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }))

    expect(mockCancel).toHaveBeenCalledWith(nth(uploads, 0).uploadId)
    expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
    expect(mockTrack).toHaveBeenCalledWith({
      name: 'attachment_discarded',
      roomId: '!room',
      input: 'pointer'
    })
  })

  it('stops a file waiting its turn: it is cancelled and never goes up', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE, new File(['y'], 'other.txt', { type: 'text/plain' }))
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    fireEvent.click(nth(screen.getAllByTestId('outgoing-cancel'), 1))
    expect(mockCancel).toHaveBeenCalledTimes(1)
    expect(mockCancel).not.toHaveBeenCalledWith(nth(uploads, 0).uploadId)
    await act(async () => {
      nth(uploads, 0).finish({ ok: true })
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
    })
    expect(attachments.sendAttachment).toHaveBeenCalledTimes(1)
  })

  it('says nothing when the user stopped the upload', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE)
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })
    mockReport.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }))
    await act(async () => {
      nth(uploads, 0).finish({ ok: false, error: 'cancelled' })
      await Promise.resolve()
    })

    expect(mockReport).not.toHaveBeenCalled()
  })

  it('keeps a failed file in the timeline as not sent, with Retry and Discard', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValue({ ok: false, error: 'network' })
    renderHost()
    await sendFiles(NOTE)

    expect(await screen.findByTestId('outgoing-failed')).toBeTruthy()
    expect(screen.getByText('chat.notSent')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'common.retry' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'chat.discard' })).toBeTruthy()
    expect(screen.queryByTestId('outgoing-progress')).toBeNull()
    expect(sender?.isSending).toBe(false)
    expect(mockReport).toHaveBeenCalledWith(
      expect.stringContaining('chat.sendFailed')
    )
  })

  it('sends a failed file again with Retry, and clears the problem shown', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'network' })
      .mockResolvedValue({ ok: true })
    renderHost()
    await sendFiles(NOTE)
    await screen.findByTestId('outgoing-failed')
    mockReport.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }))

    expect(mockReport).toHaveBeenCalledWith(null)
    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledTimes(2)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
    })
  })

  it('shows a retried file as sending again, not failed', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: 'network' })
      .mockReturnValue(new Promise(() => undefined))
    renderHost()
    await sendFiles(NOTE)
    await screen.findByTestId('outgoing-failed')

    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }))

    await waitFor(() => {
      expect(screen.queryByTestId('outgoing-failed')).toBeNull()
    })
    expect(screen.getByTestId('outgoing-progress')).toBeTruthy()
  })

  it('drops a failed file with Discard: nothing more is sent, the preview is freed', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValue({ ok: false, error: 'network' })
    renderHost()
    await sendFiles(PHOTO)
    await screen.findByTestId('outgoing-failed')
    mockReport.mockClear()
    mockTrack.mockClear()
    revokeObjectURL.mockClear()

    fireEvent.click(screen.getByRole('button', { name: 'chat.discard' }))

    expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
    expect(attachments.sendAttachment).toHaveBeenCalledTimes(1)
    expect(mockReport).toHaveBeenCalledWith(null)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:x')
    expect(mockTrack).toHaveBeenCalledWith({
      name: 'attachment_discarded',
      roomId: '!room',
      input: 'pointer'
    })
  })

  it('names the file in the problem when it is too large, and drops the bubble', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValue({ ok: false, error: 'too_large' })
    renderHost()
    await sendFiles(NOTE)

    await waitFor(() => {
      expect(mockReport).toHaveBeenCalledWith('chat.tooLargeNoLimit note.txt')
    })
    expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
  })

  it('tells the limit of the server when the file is too large (#1252)', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValue({ ok: false, error: 'too_large', maxSize: 2_000_000 })
    renderHost()
    await sendFiles(NOTE)

    await waitFor(() => {
      expect(mockReport).toHaveBeenCalledWith('chat.tooLarge note.txt 2 MB')
    })
  })

  it('drops the bubble of an empty file', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValue({ ok: false, error: 'empty_file' })
    renderHost()
    await sendFiles(NOTE)

    await waitFor(() => {
      expect(screen.queryByTestId('outgoing-attachment')).toBeNull()
    })
  })

  it('says the room is not ready, and keeps the file to send again', async () => {
    attachments.sendAttachment = jest
      .fn()
      .mockResolvedValue({ ok: false, error: 'room_not_ready' })
    renderHost()
    await sendFiles(NOTE)

    await waitFor(() => {
      expect(mockReport).toHaveBeenCalledWith('chat.notReady')
    })
    expect(screen.getByTestId('outgoing-failed')).toBeTruthy()
  })
})

describe('useAttachmentSender, edges of the waiting files and the bubbles', () => {
  beforeEach(() => {
    queryClient = new QueryClient()
    attachments.sendAttachment = jest.fn().mockResolvedValue({ ok: true })
    threadId = null
    replyId = null
    focusTarget = 'composer'
    clearReply.mockClear()
    mockTrack.mockClear()
    mockCancel.mockClear()
    mockReport.mockClear()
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
    revokeObjectURL = jest.fn()
    URL.revokeObjectURL = revokeObjectURL
  })

  /** The cross of a tile, as the strip hands it to the composer. */
  function removeTile(index: number, id?: string): void {
    const strip = sender?.composerAttachments
    if (!strip) throw new Error('no strip')
    act(() => {
      strip.onRemove(id ?? nth([...strip.items], index).id)
    })
  }

  function openTile(name: string): void {
    fireEvent.click(
      screen.getByRole('button', { name: `chat.openAttachment ${name}` })
    )
  }

  it('offers no strip and no bubbles while nothing is picked or going up', () => {
    renderHost()

    expect(sender?.composerAttachments).toBeUndefined()
    expect(sender?.outgoing).toBeNull()
    expect(sender?.viewer).toBeNull()
  })

  it('leaves the problem shown alone when nothing is picked', () => {
    renderHost()

    act(() => {
      sender?.send([])
    })

    expect(mockReport).not.toHaveBeenCalled()
  })

  it('clears the problem shown when a file is picked', async () => {
    renderHost()

    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    expect(mockReport).toHaveBeenCalledWith(null)
  })

  it('ignores the removal of a file that does not wait: nothing goes, nothing is counted', async () => {
    renderHost()
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    removeTile(0, 'unknown')

    expect(screen.getByTestId('composer-attachment')).toBeTruthy()
    expect(revokeObjectURL).not.toHaveBeenCalled()
    expect(mockTrack).not.toHaveBeenCalled()
    expect(document.activeElement).not.toBe(
      screen.getByRole('textbox', { name: 'Message' })
    )
  })

  it('closes the viewer when the file it shows is taken out', async () => {
    renderHost()
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')
    openTile('photo.png')
    expect(screen.getByTestId('image-viewer')).toBeTruthy()

    removeTile(0)

    expect(screen.queryByTestId('image-viewer')).toBeNull()
  })

  it('keeps the viewer open when another file is taken out', async () => {
    renderHost()
    pick(PHOTO)
    pick(SNAP)
    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attachment')).toHaveLength(2)
    })
    openTile('photo.png')

    removeTile(1)

    expect(screen.getByTestId('image-viewer')).toBeTruthy()
    expect(screen.getAllByTestId('composer-attachment')).toHaveLength(1)
  })

  it('closes the viewer once the files are sent', async () => {
    renderHost()
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')
    openTile('photo.png')

    act(() => {
      sender?.confirm('', [])
    })

    expect(screen.queryByTestId('image-viewer')).toBeNull()
  })

  it.each(['none', 'unset'] as const)(
    'takes a file out whatever the pane did for the focus (%s)',
    async target => {
      focusTarget = target
      renderHost()
      pick(NOTE)
      await screen.findByTestId('composer-attachment')

      removeTile(0)

      expect(screen.queryByTestId('composer-attachment')).toBeNull()
      expect(mockTrack).toHaveBeenCalledTimes(1)
    }
  )

  it('shows 100 % for a file whose size is one byte and which is all up', async () => {
    const uploads = holdUploads()
    renderHost()
    await sendFiles(NOTE)
    await waitFor(() => {
      expect(uploads).toHaveLength(1)
    })

    act(() => {
      nth(uploads, 0).onProgress({ loaded: 1, total: 1 })
    })

    expect(sender?.progress).toBe(100)
  })
})
