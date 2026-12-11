/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { OutgoingList } from './OutgoingList'
import { saveDisplayPreferences } from './displayPreferences'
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

// Need of 2026-12-04: a file going up stands on the side its message will
// land on, so the picture does not jump sideways once sent.
describe('OutgoingList, the side of the files going up', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('stands at the end with « Mine on the right » (the default)', () => {
    renderList([entry('a', PHOTO)])

    expect(
      getComputedStyle(screen.getByTestId('outgoing-attachment')).alignItems
    ).toBe('flex-end')
  })

  it.each([
    ['image', PHOTO],
    ['video', CLIP],
    ['file', NOTE]
  ])('stands at the start with « All on the left », a %s', (_kind, file) => {
    saveDisplayPreferences({ bubbleAlign: 'left' })
    renderList([entry('a', file)])

    const box = getComputedStyle(screen.getByTestId('outgoing-attachment'))
    expect(box.alignItems).toBe('flex-start')
    expect(box.paddingLeft).toBe('64px')
  })

  it('stands at the start too once failed', () => {
    saveDisplayPreferences({ bubbleAlign: 'left' })
    renderList([entry('a', PHOTO, true)])

    expect(
      getComputedStyle(screen.getByTestId('outgoing-attachment')).alignItems
    ).toBe('flex-start')
    expect(screen.getByTestId('outgoing-retry')).toBeTruthy()
  })
})
