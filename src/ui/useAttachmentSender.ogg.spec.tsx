/** @jest-environment jsdom */
// Issue #1163: an .ogg file is audio or video, the extension does not say
// which. Chrome on Windows types both `audio/ogg`; what tells them apart is
// a video track. A video .ogg must go out as a video, an audio one as audio.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { useAttachmentSender } from './useAttachmentSender'

const sendAttachment = jest.fn()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      attachments: { cancelAttachment: jest.fn(), sendAttachment }
    },
    accountKey: 'account'
  })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string) => (key === 'common.send' ? 'Send' : key),
    lang: 'en'
  })
}))
jest.mock('./useMemberSuggestions', () => ({
  useMemberSuggestions: () => () => []
}))

let probe: { width: number; height: number; fails: boolean }

function Host(): ReactElement {
  const composerFocus = useRef<(() => void) | null>(null)
  const hook = useAttachmentSender(
    '!room',
    null,
    jest.fn(),
    undefined,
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
      {hook.viewer}
      {hook.outgoing}
    </>
  )
}

/** A browser that decodes the file as `probe` says (jsdom loads no media). */
function stubBrowserMedia(): void {
  jest
    .spyOn(HTMLMediaElement.prototype, 'duration', 'get')
    .mockImplementation(() => 5)
  jest
    .spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get')
    .mockImplementation(() => probe.width)
  jest
    .spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get')
    .mockImplementation(() => probe.height)
  jest
    .spyOn(HTMLMediaElement.prototype, 'src', 'set')
    .mockImplementation(function (this: HTMLMediaElement) {
      queueMicrotask(() => {
        if (probe.fails) this.dispatchEvent(new Event('error'))
        else {
          this.dispatchEvent(new Event('loadedmetadata'))
          this.dispatchEvent(new Event('loadeddata'))
        }
      })
    })
  jest
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => ({ drawImage: jest.fn() }) as never)
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => {
    cb(null)
  })
}

async function sendPicked(file: File): Promise<{ mimeType: string }> {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <Host />
    </QueryClientProvider>
  )
  fireEvent.change(screen.getByTestId('composer-file'), {
    target: { files: [file] }
  })
  await screen.findByTestId('composer-attachment')
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  })
  await waitFor(() => {
    expect(sendAttachment).toHaveBeenCalledTimes(1)
  })
  const call = sendAttachment.mock.calls[0] as [unknown, { mimeType: string }]
  return call[1]
}

describe('sending an .ogg file', () => {
  beforeEach(() => {
    sendAttachment.mockReset().mockResolvedValue({ ok: true })
    probe = { width: 640, height: 360, fails: false }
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
    URL.revokeObjectURL = jest.fn()
    stubBrowserMedia()
  })

  it('goes as a video when the file has a video track, though the browser calls it audio/ogg', async () => {
    const sent = await sendPicked(
      new File(['x'], 'screen-capture.ogg', { type: 'audio/ogg' })
    )

    expect(sent.mimeType).toBe('video/ogg')
  })

  it('goes as a video when the browser gave no type at all', async () => {
    const sent = await sendPicked(new File(['x'], 'clip.ogg', { type: '' }))

    expect(sent.mimeType).toBe('video/ogg')
  })

  it('stays audio when the file has no video track', async () => {
    probe = { width: 0, height: 0, fails: false }

    const sent = await sendPicked(
      new File(['x'], 'song.ogg', { type: 'audio/ogg' })
    )

    expect(sent.mimeType).toBe('audio/ogg')
  })

  it('stays audio, and is still sent, when the browser cannot read the file', async () => {
    probe = { width: 0, height: 0, fails: true }

    const sent = await sendPicked(
      new File(['x'], 'odd.ogg', { type: 'audio/ogg' })
    )

    expect(sent.mimeType).toBe('audio/ogg')
  })
})
