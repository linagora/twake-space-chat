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
const attach = jest.fn()

/**
 * `editing`: a message is being corrected. Assumed API of the fix: the
 * composer of useMessageActions says `isEditing`; the context stays the
 * « Editing » banner.
 */
function render({
  editing,
  waiting = false,
  withPoll = false,
  withDrive = false
}: {
  editing: boolean
  waiting?: boolean
  withPoll?: boolean
  withDrive?: boolean
}): void {
  const uploads = {
    attach,
    composerFocus: { current: null },
    gif: { tab: undefined },
    drive: {
      button: withDrive ? { label: 'Drive', onClick: jest.fn() } : undefined
    },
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
      isEditing: editing,
      context: editing
        ? {
            title: 'Editing',
            text: 'old text',
            cancelLabel: 'Cancel',
            onCancel: jest.fn()
          }
        : null,
      initialText: editing ? 'old text' : '',
      initialPicked: [],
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
        poll={withPoll ? { label: 'Poll', onClick: jest.fn() } : undefined}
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

describe('ConversationComposer, editing a message', () => {
  beforeEach(() => {
    onSend.mockClear()
    confirm.mockClear()
    attach.mockClear()
  })

  it('shows no « + » while a message is edited when nothing else is offered', () => {
    render({ editing: true })

    expect(screen.queryByRole('button', { name: 'chat.attach' })).toBeNull()
  })

  it('still offers to attach a file when no message is edited', () => {
    render({ editing: false })

    expect(screen.getByRole('button', { name: 'chat.attach' })).toBeTruthy()
  })

  it('keeps the poll but no file entry in the « + » while a message is edited', () => {
    render({ editing: true, withPoll: true, withDrive: true })

    fireEvent.click(screen.getByRole('button', { name: 'chat.attach' }))

    expect(screen.getByTestId('composer-poll')).toBeTruthy()
    expect(screen.queryByTestId('composer-computer')).toBeNull()
    expect(screen.queryByTestId('composer-drive')).toBeNull()
  })

  it('offers the computer, Drive and the poll in the « + » when no message is edited', () => {
    render({ editing: false, withPoll: true, withDrive: true })

    fireEvent.click(screen.getByRole('button', { name: 'chat.attach' }))

    expect(screen.getByTestId('composer-computer')).toBeTruthy()
    expect(screen.getByTestId('composer-drive')).toBeTruthy()
    expect(screen.getByTestId('composer-poll')).toBeTruthy()
  })

  it('does not take a file pasted into the edit', () => {
    render({ editing: true })
    const file = new File(['x'], 'shot.png', { type: 'image/png' })

    fireEvent.paste(screen.getByRole('textbox', { name: 'Message' }), {
      clipboardData: { files: [file], getData: () => '' }
    })

    expect(attach).not.toHaveBeenCalled()
  })

  it('sends the edit as an edit', () => {
    render({ editing: true })

    typeAndSend('new text')

    expect(onSend).toHaveBeenCalledWith('new text', expect.anything())
    expect(confirm).not.toHaveBeenCalled()
  })

  it('does not show files picked before the edit began', () => {
    render({ editing: true, waiting: true })

    expect(screen.queryByTestId('composer-attachment')).toBeNull()
  })

  it('sends the edit as an edit even with files picked before it began', () => {
    render({ editing: true, waiting: true })

    typeAndSend('new text')

    expect(onSend).toHaveBeenCalledWith('new text', expect.anything())
    expect(confirm).not.toHaveBeenCalled()
  })
})
