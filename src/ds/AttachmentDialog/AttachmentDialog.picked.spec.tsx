/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AttachmentDialog } from './AttachmentDialog'

const mentionPattern = (names: readonly string[]): RegExp | null =>
  names.length === 0 ? null : new RegExp(`(${names.join('|')})`, 'gu')

// Bug of 2026-11-10: the people picked after « @ » in the composer were lost
// when the text became the caption of a pasted image
describe('AttachmentDialog caption started from a draft with people picked', () => {
  it('sends the people picked in the draft without picking them again', () => {
    const onSend = jest.fn()
    const ada = { id: '@ada:x', label: 'Ada Lovelace' }
    renderWithTheme(
      <AttachmentDialog
        title="Send photo.png"
        previews={[
          {
            src: 'blob:photo',
            kind: 'image',
            name: 'photo.png',
            sizeLabel: '2.4 MB'
          }
        ]}
        placeholder="Add caption"
        attachLabel="Attach"
        sendLabel="Send"
        closeLabel="Close"
        initialCaption="Hello Ada Lovelace"
        initialPicked={[ada]}
        mentionPattern={mentionPattern}
        onSend={onSend}
        onAttach={jest.fn()}
        onCancel={jest.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledWith(
      'Hello Ada Lovelace',
      expect.arrayContaining([expect.objectContaining({ id: '@ada:x' })])
    )
  })
})
