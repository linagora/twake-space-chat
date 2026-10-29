/** @jest-environment jsdom */
import { act, fireEvent, screen, within } from '@testing-library/react'
import { useRef, type ReactElement } from 'react'

import { Composer } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'

import { useAttachmentSender } from './useAttachmentSender'

jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: { tracking: { trackUiAction: jest.fn() }, attachments: {} }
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

describe('useAttachmentSender', () => {
  beforeEach(() => {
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
      renderWithTheme(<Host />)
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
    renderWithTheme(<Host />)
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
})
