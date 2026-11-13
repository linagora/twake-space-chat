/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ConversationComposer } from './ConversationComposer'

jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: { tracking: { trackUiAction: jest.fn() } } })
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
jest.mock('./useRoomSuggestions', () => ({
  useRoomSuggestions: () => () => []
}))
jest.mock('./useScribe', () => ({ useScribe: () => undefined }))
jest.mock('./ComposerPicker', () => ({ ComposerPicker: () => null }))

const onSend = jest.fn()
const confirm = jest.fn()

function render(
  waiting: boolean,
  draft?: { text: string; picked: { id: string; label: string }[] }
): void {
  const uploads = {
    attach: jest.fn(),
    composerFocus: { current: null },
    gif: { tab: undefined },
    drive: { button: undefined },
    attachments: {
      confirm,
      composerAttachments: waiting
        ? {
            items: [
              { id: 'a', name: 'photo.png', kind: 'image', src: 'blob:photo' }
            ],
            openLabel: (name: string) => `Open ${name}`,
            removeLabel: (name: string) => `Remove ${name}`,
            onOpen: jest.fn(),
            onRemove: jest.fn()
          }
        : undefined
    }
  }
  const messageActions = {
    composer: {
      key: 'k',
      context: null,
      initialText: draft?.text ?? '',
      initialPicked: draft?.picked ?? [],
      onPickedChange: jest.fn(),
      onTextChange: jest.fn(),
      editLatest: jest.fn(),
      onSend
    }
  }
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ConversationComposer
        roomId="!room"
        placeholder="Message"
        messageActions={messageActions as never}
        uploads={uploads as never}
        botCommands={{ commands: [], suggest: () => [] }}
        messages={[]}
        report={jest.fn()}
      />
    </QueryClientProvider>
  )
}

function typeAndSend(value: string): void {
  const field = screen.getByRole('textbox', { name: 'Message' })
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
  act(() => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  })
}

describe('ConversationComposer, files waiting', () => {
  beforeEach(() => {
    onSend.mockClear()
    confirm.mockClear()
  })

  it('shows the files waiting above the field', () => {
    render(true)

    expect(screen.getByTestId('composer-attachment')).toBeTruthy()
  })

  it('sends the text with the waiting files, not as a message of its own', () => {
    render(true)

    typeAndSend('Our new office')

    expect(confirm).toHaveBeenCalledWith('Our new office', expect.anything())
    expect(onSend).not.toHaveBeenCalled()
  })

  it('sends the files with no text at all', () => {
    render(true)

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })

    expect(confirm).toHaveBeenCalledWith('', expect.anything())
    expect(onSend).not.toHaveBeenCalled()
  })

  it('hands the people picked after @ to the sending of the files, to stay mentions', () => {
    render(true, {
      text: 'Hello Ada Lovelace',
      picked: [{ id: '@ada:x', label: 'Ada Lovelace' }]
    })

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    })

    expect(confirm).toHaveBeenCalledWith('Hello Ada Lovelace', [
      expect.objectContaining({ id: '@ada:x' })
    ])
  })

  it('sends a plain message when no file waits', () => {
    render(false)

    typeAndSend('Hello')

    expect(onSend).toHaveBeenCalledWith('Hello', expect.anything())
    expect(confirm).not.toHaveBeenCalled()
  })
})
