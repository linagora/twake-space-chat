/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AttachmentDialog } from './AttachmentDialog'

const video = {
  src: 'blob:clip',
  kind: 'video' as const,
  name: 'Screen Recording.mov',
  sizeLabel: '1.8 KB'
}

function renderDialog(): void {
  renderWithTheme(
    <AttachmentDialog
      title="Send Screen Recording.mov"
      previews={[video]}
      placeholder="Add caption"
      attachLabel="Attach"
      sendLabel="Send"
      closeLabel="Close"
      onSend={jest.fn()}
      onAttach={jest.fn()}
      onCancel={jest.fn()}
    />
  )
}

describe('AttachmentDialog', () => {
  it('shows a frame of a video, never playing', () => {
    renderDialog()

    const frame = screen.getByTestId('attachment-video')
    expect(frame.getAttribute('src')).toBe('blob:clip#t=0.1')
    expect(frame.hasAttribute('controls')).toBe(false)
    expect(frame.hasAttribute('autoplay')).toBe(false)
  })

  it('shows the name and size of a video the browser cannot read', () => {
    renderDialog()

    fireEvent.error(screen.getByTestId('attachment-video'))

    expect(screen.queryByTestId('attachment-video')).toBeNull()
    expect(screen.getByTestId('attachment-file').textContent).toBe(
      'Screen Recording.mov1.8 KB'
    )
  })

  it('shows a tile with the name and size of any other file', () => {
    renderWithTheme(
      <AttachmentDialog
        title="Send 2 files"
        previews={[
          video,
          {
            src: 'notes.txt',
            kind: 'file',
            name: 'notes.txt',
            sizeLabel: '22 B'
          }
        ]}
        placeholder="Add caption"
        attachLabel="Attach"
        sendLabel="Send"
        closeLabel="Close"
        onSend={jest.fn()}
        onAttach={jest.fn()}
        onCancel={jest.fn()}
      />
    )

    expect(screen.getByTestId('attachment-file').textContent).toBe(
      'notes.txt22 B'
    )
  })
})
