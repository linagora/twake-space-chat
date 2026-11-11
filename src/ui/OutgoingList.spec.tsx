/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { OutgoingList } from './OutgoingList'
import { type OutgoingFile } from './outgoingFiles'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

function entry(id: string, file: File, isFailed = false): OutgoingFile {
  return {
    id,
    item: {
      id,
      file,
      previewUrl: 'blob:local',
      info: Promise.resolve({
        dimensions: null,
        duration: null,
        thumbnail: null
      })
    },
    dimensions: null,
    isFailed,
    send: { caption: '', mentions: [], replyToId: null, batch: 'b' }
  }
}

const PHOTO = new File(['x'], 'photo.png', { type: 'image/png' })
const CLIP = new File(['x'], 'clip.mp4', { type: 'video/mp4' })
const NOTE = new File(['x'], 'note.txt', { type: 'text/plain' })

function renderList(
  entries: OutgoingFile[],
  currentId: string | null = null,
  progress: number | null = null
): void {
  renderWithTheme(
    <OutgoingList
      entries={entries}
      currentId={currentId}
      progress={progress}
      onCancel={jest.fn()}
      onRetry={jest.fn()}
      onDiscard={jest.fn()}
    />
  )
}

describe('OutgoingList, how each file is shown', () => {
  it('shows a picture as a picture, a video as a video and any other file by its name', () => {
    renderList([entry('a', PHOTO), entry('b', CLIP), entry('c', NOTE)])

    const kinds = screen
      .getAllByTestId('outgoing-attachment')
      .map(bubble => bubble.getAttribute('data-kind'))
    expect(kinds).toEqual(['image', 'video', 'file'])
  })

  it('shows the progress on the file going up only', () => {
    renderList([entry('a', NOTE), entry('b', CLIP)], 'b', 40)

    const [first, second] = screen.getAllByTestId('outgoing-progress')
    expect(first?.getAttribute('aria-valuenow')).toBeNull()
    expect(second?.getAttribute('aria-valuenow')).toBe('40')
  })

  it('shows a failed file as not sent whatever the progress', () => {
    renderList([entry('a', NOTE, true)], 'a', 40)

    expect(screen.getByTestId('outgoing-failed')).toBeTruthy()
    expect(screen.queryByTestId('outgoing-progress')).toBeNull()
  })
})
