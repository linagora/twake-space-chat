/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { saveDraft, saveDraftPicked } from './drafts'
import { useAttachmentSender } from './useAttachmentSender'

const attachments: { sendAttachment?: jest.Mock } = {}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: { tracking: { trackUiAction: jest.fn() }, attachments },
    accountKey: 'account'
  })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string) =>
      key === 'common.send' ? 'Send' : key === 'common.close' ? 'Close' : key,
    lang: 'en'
  })
}))
jest.mock('./useMemberSuggestions', () => ({
  useMemberSuggestions: () => () => []
}))

function Host(): ReactElement {
  const composerFocus = useRef<(() => void) | null>(null)
  const attachments = useAttachmentSender(
    '!room',
    null,
    jest.fn(),
    { key: 'draft', clear: jest.fn() },
    undefined,
    composerFocus
  )
  return (
    <>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={jest.fn()}
        onAttach={file => {
          attachments.send([file])
        }}
        focusRef={composerFocus}
      />
      {attachments.dialog}
      {attachments.outgoing}
    </>
  )
}

async function pickFile(): Promise<void> {
  const file = new File(['x'], 'note.txt', { type: 'text/plain' })
  fireEvent.change(screen.getByTestId('composer-file'), {
    target: { files: [file] }
  })
  await screen.findByTestId('attachment-dialog')
}

let queryClient: QueryClient

describe('useAttachmentSender', () => {
  beforeEach(() => {
    queryClient = new QueryClient()
    delete attachments.sendAttachment
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    })
    URL.createObjectURL = jest.fn(() => 'blob:x')
    URL.revokeObjectURL = jest.fn()
  })

  it.each([
    ['sent', 'Send'],
    ['cancelled', 'Close']
  ])(
    'puts the focus back on the message field once the file is %s',
    async (_, button) => {
      renderWithTheme(
        <QueryClientProvider client={queryClient}>
          <Host />
        </QueryClientProvider>
      )
      await pickFile()

      act(() => {
        fireEvent.click(
          within(screen.getByTestId('attachment-dialog')).getByRole('button', {
            name: button
          })
        )
      })

      expect(screen.queryByTestId('attachment-dialog')).toBeNull()
      expect(document.activeElement).toBe(
        screen.getByRole('textbox', { name: 'Message' })
      )
    }
  )

  it('leaves the focus on the opener, not on the page, when the field is not focused', async () => {
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    })
    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <Host />
      </QueryClientProvider>
    )
    const opener = screen.getByRole('textbox', { name: 'Message' })
    opener.focus()
    await pickFile()
    act(() => {
      fireEvent.click(
        within(screen.getByTestId('attachment-dialog')).getByRole('button', {
          name: 'Close'
        })
      )
    })

    expect(document.activeElement).toBe(opener)
  })
  it("keeps the file's bubble until the room's view holds its message (D513)", async () => {
    attachments.sendAttachment = jest.fn().mockResolvedValue({ ok: true })
    // jsdom has no File.arrayBuffer
    Object.defineProperty(File.prototype, 'arrayBuffer', {
      configurable: true,
      value: () => Promise.resolve(new ArrayBuffer(1))
    })
    let refreshed: () => void = () => undefined
    const invalidate = jest
      .spyOn(queryClient, 'invalidateQueries')
      .mockImplementation(
        () =>
          new Promise<void>(resolve => {
            refreshed = resolve
          })
      )
    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <Host />
      </QueryClientProvider>
    )
    await pickFile()
    act(() => {
      fireEvent.click(
        within(screen.getByTestId('attachment-dialog')).getByRole('button', {
          name: 'Send'
        })
      )
    })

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
  // Bug of 2026-11-10: the caption went out with `m.mentions: {}` and no links
  it('sends the people picked in the draft as mentions of the caption', async () => {
    const sendAttachment = jest.fn().mockResolvedValue({ ok: true })
    attachments.sendAttachment = sendAttachment
    Object.defineProperty(File.prototype, 'arrayBuffer', {
      configurable: true,
      value: () => Promise.resolve(new ArrayBuffer(1))
    })
    saveDraft('draft', 'Hello Ada Lovelace')
    saveDraftPicked('draft', [{ id: '@ada:x', label: 'Ada Lovelace' }])
    renderWithTheme(
      <QueryClientProvider client={queryClient}>
        <Host />
      </QueryClientProvider>
    )
    await pickFile()
    act(() => {
      fireEvent.click(
        within(screen.getByTestId('attachment-dialog')).getByRole('button', {
          name: 'Send'
        })
      )
    })

    await waitFor(() => {
      expect(sendAttachment).toHaveBeenCalled()
    })
    expect(sendAttachment).toHaveBeenCalledWith(
      '!room',
      expect.objectContaining({
        caption: 'Hello Ada Lovelace',
        captionMentions: [{ userId: '@ada:x', name: 'Ada Lovelace' }]
      }),
      expect.anything()
    )
  })
})
