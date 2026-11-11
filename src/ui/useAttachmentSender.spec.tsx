/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { useAttachmentSender } from './useAttachmentSender'

const attachments: { sendAttachment?: jest.Mock } = {}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      attachments: { cancelAttachment: jest.fn(), ...attachments }
    },
    accountKey: 'account'
  })
}))
// Labels with the name of the file: `chat.removeAttachment` and
// `chat.openAttachment` take `{ name }`
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { name?: string }) =>
      key === 'common.send'
        ? 'Send'
        : key === 'common.close'
          ? 'Close'
          : params?.name
            ? `${key} ${params.name}`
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

/**
 * What the panes do with the hook: the strip goes to the composer, and the
 * composer sends the files with its own text as the caption.
 */
function Host(): ReactElement {
  const composerFocus = useRef<(() => void) | null>(null)
  const hook = useAttachmentSender(
    '!room',
    threadId,
    jest.fn(),
    replyId ? { id: replyId, clear: clearReply } : undefined,
    composerFocus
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
    expect(within(tile).getByText('note.txt')).toBeTruthy()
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
    renderHost()
    typeInto('Trip')
    pick(PHOTO)
    pick(SNAP)
    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attachment')).toHaveLength(2)
    })

    send()

    await waitFor(() => {
      expect(attachments.sendAttachment).toHaveBeenCalledTimes(2)
    })
    const calls = (attachments.sendAttachment?.mock.calls ?? []) as [
      unknown,
      Sent
    ][]
    const a = nth(calls, 0)[1]
    const b = nth(calls, 1)[1]
    expect(a).toEqual(
      expect.objectContaining({ name: 'photo.png', caption: '' })
    )
    expect(b).toEqual(
      expect.objectContaining({ name: 'snap.png', caption: 'Trip' })
    )
    expect(a.batch).toBe(b.batch)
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
})
