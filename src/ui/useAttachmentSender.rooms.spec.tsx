/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { draftKey, readDraft, saveDraft, setDraftAccount } from './drafts'
import { useAttachmentSender } from './useAttachmentSender'

const mockSend = jest.fn()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      attachments: {
        cancelAttachment: jest.fn(),
        sendAttachment: (...args: unknown[]): unknown => mockSend(...args)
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

const NOTE = new File(['x'], 'note.txt', { type: 'text/plain' })
const PHOTO = new File(['x'], 'photo.png', { type: 'image/png' })

/** What a pane does with the hook, for the room it is given. */
function Pane({ roomId }: { roomId: string }): ReactElement {
  const composerFocus = useRef<(() => void) | null>(null)
  const hook = useAttachmentSender(
    roomId,
    null,
    jest.fn(),
    undefined,
    composerFocus
  )
  return (
    <Composer
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      initialText={readDraft(draftKey(roomId))}
      onTextChange={text => {
        saveDraft(draftKey(roomId), text)
      }}
      onSend={(text, picked) => {
        hook.confirm(text, picked)
      }}
      onAttach={file => {
        hook.send([file])
      }}
      attachments={hook.composerAttachments}
      focusRef={composerFocus}
    />
  )
}

/** Switching room as RoomsScreen does: one pane per room, `key={id}`. */
function Screen({ roomId }: { roomId: string }): ReactElement {
  return (
    <QueryClientProvider client={queryClient}>
      <Pane key={roomId} roomId={roomId} />
    </QueryClientProvider>
  )
}

const queryClient = new QueryClient()
let view: ReturnType<typeof renderWithTheme>
const open = (roomId: string): void => {
  view.rerender(themed(<Screen roomId={roomId} />))
}
const pick = (...files: File[]): void => {
  fireEvent.change(screen.getByTestId('composer-file'), { target: { files } })
}
const tiles = (): string[] =>
  screen.queryAllByTestId('composer-attachment').map(t => t.textContent)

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

describe('a file waiting in the composer when the room changes', () => {
  beforeEach(() => {
    localStorage.clear()
    setDraftAccount('@me:x')
    mockSend.mockReset().mockResolvedValue({ ok: true })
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
    view = renderWithTheme(<Screen roomId="!a" />)
  })

  it('is still there, with no text, when back in its room', async () => {
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    open('!b')
    open('!a')

    expect(tiles()).toEqual([expect.stringContaining('note.txt')])
  })

  it('is sent from its room after the round trip', async () => {
    pick(NOTE)
    await screen.findByTestId('composer-attachment')
    open('!b')
    open('!a')

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })

    await waitFor(() => {
      expect(mockSend).toHaveBeenCalledTimes(1)
    })
    expect(mockSend).toHaveBeenCalledWith(
      '!a',
      expect.objectContaining({ name: 'note.txt' }),
      expect.anything()
    )
  })

  it('does not show in another room', async () => {
    pick(NOTE)
    await screen.findByTestId('composer-attachment')

    open('!b')

    expect(tiles()).toEqual([])
  })

  it('does not take the place of what another room waits with', async () => {
    pick(NOTE)
    await screen.findByTestId('composer-attachment')
    open('!b')
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    open('!a')
    expect(tiles()).toEqual([expect.stringContaining('note.txt')])
    open('!b')
    expect(tiles()).toEqual([expect.stringContaining('photo.png')])
  })

  it('is gone for good once sent', async () => {
    pick(NOTE)
    await screen.findByTestId('composer-attachment')
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })
    await waitFor(() => {
      expect(mockSend).toHaveBeenCalledTimes(1)
    })

    open('!b')
    open('!a')

    expect(tiles()).toEqual([])
  })

  it('is gone for good once removed', async () => {
    pick(NOTE)
    await screen.findByTestId('composer-attachment')
    fireEvent.click(
      screen.getByRole('button', { name: 'chat.removeAttachment note.txt' })
    )

    open('!b')
    open('!a')

    expect(tiles()).toEqual([])
  })

  it('comes back with the text typed beside it', async () => {
    typeInto('Our new office')
    pick(PHOTO)
    await screen.findByTestId('composer-attachment')

    open('!b')
    open('!a')

    expect(tiles()).toEqual([expect.stringContaining('photo.png')])
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'Our new office'
    )
  })
})
