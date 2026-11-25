/** @jest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react'

import { useConversationUploads } from './useConversationUploads'

const app = {
  messages: { sendMessage: jest.fn() },
  threads: { replyInThread: jest.fn() }
}
jest.mock('./chatAppContext', () => ({ useChatApp: () => ({ app }) }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: { reason?: string }) =>
      params?.reason ? `${key} ${params.reason}` : key
  })
}))
jest.mock('./describeError', () => ({
  describeError: (_t: unknown, e: string) => e
}))

const attachments: {
  send: jest.Mock
  isSending: boolean
  progress: number | null
} = { send: jest.fn(), isSending: false, progress: null }
jest.mock('./useAttachmentSender', () => ({
  useAttachmentSender: () => ({
    ...attachments,
    outgoing: null,
    viewer: null
  })
}))
jest.mock('./useGifPicker', () => ({
  useGifPicker: () => ({ isSending: false, progress: null })
}))
let gifsOff = false
jest.mock('./RoomGifsSection', () => ({ useGifsOff: () => gifsOff }))

interface DrivePickerCallbacks {
  onFiles: (files: readonly File[], shortcuts: number) => void
  onLinks: (links: readonly { name: string; url: string }[]) => void
}
let drive: DrivePickerCallbacks
jest.mock('./useDrivePicker', () => ({
  useDrivePicker: (
    _room: string,
    onFiles: DrivePickerCallbacks['onFiles'],
    onLinks: DrivePickerCallbacks['onLinks']
  ) => {
    drive = { onFiles, onLinks }
    return { button: undefined, dialog: null }
  }
}))

const report = jest.fn()
const onSending = jest.fn()
const clear = jest.fn()
let uploads: ReturnType<typeof useConversationUploads>
let threadId: string | null
let replyId: string | null
let listensToSending = true

function Host(): React.ReactElement {
  uploads = useConversationUploads({
    roomId: '!room',
    threadId,
    report,
    isReady: true,
    reply: replyId ? { id: replyId, clear } : undefined,
    onSending: listensToSending ? onSending : undefined
  })
  return (
    <>
      {uploads.progress}
      {uploads.dialogs}
    </>
  )
}

const GIF = new File(['x'], 'fun.gif', { type: 'image/gif' })
const PNG = new File(['x'], 'photo.png', { type: 'image/png' })

beforeEach(() => {
  jest.clearAllMocks()
  gifsOff = false
  attachments.isSending = false
  threadId = null
  replyId = null
  listensToSending = true
  app.messages.sendMessage.mockResolvedValue({ ok: true })
  app.threads.replyInThread.mockResolvedValue({ ok: true })
  render(<Host />)
})

describe('useConversationUploads, files dropped or picked', () => {
  it('sends every file when the room keeps its GIFs, saying it is about to', () => {
    act(() => {
      uploads.attach([GIF, PNG])
    })

    expect(onSending).toHaveBeenCalledTimes(1)
    expect(attachments.send).toHaveBeenCalledWith([GIF, PNG])
    expect(report).not.toHaveBeenCalled()
  })

  it('says it is about to send before the files go out', () => {
    act(() => {
      uploads.attach([PNG])
    })

    expect(onSending.mock.invocationCallOrder[0]).toBeLessThan(
      attachments.send.mock.invocationCallOrder[0] ?? 0
    )
  })

  it('refuses the GIFs of a room that turned them off (D146) and says so', () => {
    gifsOff = true
    render(<Host />)

    act(() => {
      uploads.attach([GIF, PNG])
    })

    expect(attachments.send).toHaveBeenCalledWith([PNG])
    expect(report).toHaveBeenCalledWith('info.gifs.off')
  })

  it('sends nothing, and does not announce a send, when only GIFs were given to a room with GIFs off', () => {
    gifsOff = true
    render(<Host />)

    act(() => {
      uploads.attach([GIF])
    })

    expect(attachments.send).not.toHaveBeenCalled()
    expect(onSending).not.toHaveBeenCalled()
    expect(report).toHaveBeenCalledWith('info.gifs.off')
  })

  it('reports the refusal after the send, which clears the problem shown', () => {
    gifsOff = true
    render(<Host />)

    act(() => {
      uploads.attach([GIF, PNG])
    })

    expect(report.mock.invocationCallOrder[0]).toBeGreaterThan(
      attachments.send.mock.invocationCallOrder[0] ?? 0
    )
  })

  it('sends the files of a pane that does not listen for the start of a send', () => {
    listensToSending = false
    cleanup()
    render(<Host />)

    act(() => {
      uploads.attach([PNG])
    })

    expect(attachments.send).toHaveBeenCalledWith([PNG])
  })

  it('does nothing for an empty drop', () => {
    act(() => {
      uploads.attach([])
    })

    expect(attachments.send).not.toHaveBeenCalled()
    expect(onSending).not.toHaveBeenCalled()
    expect(report).not.toHaveBeenCalled()
  })

  it('sends the files from Drive as attachments and says shortcuts were left out', () => {
    act(() => {
      drive.onFiles([PNG], 2)
    })

    expect(attachments.send).toHaveBeenCalledWith([PNG])
    expect(report).toHaveBeenCalledWith('drive.shortcuts')
  })

  it('says a single shortcut was left out', () => {
    act(() => {
      drive.onFiles([PNG], 1)
    })

    expect(report).toHaveBeenCalledWith('drive.shortcuts')
  })

  it('does not mention shortcuts when none was left out', () => {
    act(() => {
      drive.onFiles([PNG], 0)
    })

    expect(report).not.toHaveBeenCalledWith('drive.shortcuts')
  })
})

describe('useConversationUploads, Drive links (D200)', () => {
  const links = [
    { name: 'Plan.pdf', url: 'https://drive/a' },
    { name: 'Notes [v2].md', url: 'https://drive/b' }
  ]

  it('sends one message, a link per line, with « [ » and « ] » taken out of the names', () => {
    act(() => {
      drive.onLinks(links)
    })

    expect(app.messages.sendMessage).toHaveBeenCalledTimes(1)
    expect(app.messages.sendMessage).toHaveBeenCalledWith(
      '!room',
      '[Plan.pdf](https://drive/a)\n[Notes v2.md](https://drive/b)',
      { input: 'pointer', replyToId: null }
    )
    expect(onSending).toHaveBeenCalledTimes(1)
  })

  it('sends the links of a pane that does not listen for the start of a send', () => {
    listensToSending = false
    cleanup()
    render(<Host />)

    act(() => {
      drive.onLinks(links.slice(0, 1))
    })

    expect(app.messages.sendMessage).toHaveBeenCalledTimes(1)
  })

  it('answers the reply in progress, then ends it', async () => {
    replyId = '$quoted'
    render(<Host />)

    await act(async () => {
      drive.onLinks(links)
      await Promise.resolve()
    })

    expect(app.messages.sendMessage).toHaveBeenCalledWith(
      '!room',
      expect.any(String),
      { input: 'pointer', replyToId: '$quoted' }
    )
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it('keeps the reply when nothing went out', async () => {
    replyId = '$quoted'
    app.messages.sendMessage.mockResolvedValue({ ok: false, error: 'boom' })
    render(<Host />)

    await act(async () => {
      drive.onLinks(links)
      await Promise.resolve()
    })

    expect(clear).not.toHaveBeenCalled()
    expect(report).toHaveBeenCalledWith('chat.sendFailed boom')
  })

  it('goes into the thread when the conversation is a thread', () => {
    threadId = '$root'
    render(<Host />)

    act(() => {
      drive.onLinks(links.slice(0, 1))
    })

    expect(app.threads.replyInThread).toHaveBeenCalledWith(
      '!room',
      '$root',
      '[Plan.pdf](https://drive/a)',
      { input: 'pointer' }
    )
    expect(app.messages.sendMessage).not.toHaveBeenCalled()
  })

  // Clément, 2026-11-25 (reverses D88 « no quote in a thread »): in a thread
  // too, what goes out during a reply answers the message quoted
  it('answers the reply in progress in a thread too, then ends it', async () => {
    threadId = '$root'
    replyId = '$quoted'
    cleanup()
    render(<Host />)

    await act(async () => {
      drive.onLinks(links.slice(0, 1))
      await Promise.resolve()
    })

    expect(app.threads.replyInThread).toHaveBeenCalledWith(
      '!room',
      '$root',
      '[Plan.pdf](https://drive/a)',
      { input: 'pointer', replyToId: '$quoted' }
    )
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it('reports in words a link message that failed', async () => {
    app.messages.sendMessage.mockResolvedValue({ ok: false, error: 'offline' })

    await act(async () => {
      drive.onLinks(links)
      await Promise.resolve()
    })

    expect(report).toHaveBeenCalledWith('chat.sendFailed offline')
  })
})

describe('useConversationUploads, the progress bar', () => {
  it('shows none while nothing goes up', () => {
    expect(screen.queryByTestId('upload-progress')).toBeNull()
  })

  it('shows the progress of the file going up when it has no bubble of its own', () => {
    attachments.isSending = true
    attachments.progress = 40
    cleanup()
    render(<Host />)

    const bar = screen.getByTestId('upload-progress')
    expect(bar.getAttribute('aria-valuenow')).toBe('40')
    attachments.progress = null
  })

  it('shows an empty bar, not an indeterminate one, once the upload started at 0 %', () => {
    attachments.isSending = true
    attachments.progress = 0
    cleanup()
    render(<Host />)

    const bar = screen.getByTestId('upload-progress')
    expect(bar.getAttribute('aria-valuenow')).toBe('0')
    attachments.progress = null
  })

  it('shows an indeterminate bar before the first byte', () => {
    attachments.isSending = true
    cleanup()
    render(<Host />)

    const bar = screen.getByTestId('upload-progress')
    expect(bar.getAttribute('aria-valuenow')).toBeNull()
  })
})
