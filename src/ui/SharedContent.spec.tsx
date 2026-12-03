/** @jest-environment jsdom */
// The Media tab of the room info opens a video in the viewer of Chat, as a
// picture, instead of jumping to its message (Clément, 2026-11-06).
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Attachment } from '@/domain/attachment'
import { aMessage } from '@/test/builders'
import { exposedText, isHiddenFromReaders } from '@/test/exposedText'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { longestFadeOrMove, withAncestors } from '@/test/motion'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { SharedContent } from './SharedContent'

const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const clip: Attachment = {
  kind: 'video',
  name: 'clip.mp4',
  mimeType: 'video/mp4',
  size: 1000,
  isEncrypted: false,
  dimensions: { width: 320, height: 180 },
  duration: 13_000
}

beforeEach(() => {
  stubMediaBrowser()
})
afterEach(() => {
  jest.restoreAllMocks()
})

it('opens a video of the Media tab in the viewer, where it plays, and stays in the info', async () => {
  const repository = new InMemoryChatRepository({
    messages: { '!r': [aMessage({ id: '$v', text: '', attachment: clip })] }
  })
  repository.attachmentContents.set('$v', new Uint8Array([1, 2, 3]))
  renderInChatApp(<SharedContent roomId="!r" tab="media" />, repository)

  fireEvent.click(await screen.findByRole('button', { name: 'clip.mp4' }))

  const viewer = await screen.findByTestId('image-viewer')
  await waitFor(() => {
    expect(viewer.querySelector('video')?.getAttribute('src')).toBe(
      'blob:video/mp4'
    )
  })
  expect(mockSetSearchParams).not.toHaveBeenCalled()
})

// D632: in the Files tab a name is cut in its middle, its last 8 characters
// (extension, version) kept in view.
it('keeps the last 8 characters of a long file name in the Files tab', async () => {
  const name = `${'quarterly-report-'.repeat(11)}final-2025.pdf`
  const file: Attachment = {
    kind: 'file',
    name,
    mimeType: 'application/pdf',
    size: 1000,
    isEncrypted: false,
    dimensions: null,
    duration: null
  }
  const repository = new InMemoryChatRepository({
    messages: { '!r': [aMessage({ id: '$f', text: '', attachment: file })] }
  })
  renderInChatApp(<SharedContent roomId="!r" tab="files" />, repository)

  const row = await screen.findByTestId('shared-file')

  const end = within(row).getByText('2025.pdf')
  expect(getComputedStyle(end).flexShrink).toBe('0')
  const start = within(row).getByText(name.slice(0, -8))
  expect(getComputedStyle(start).textOverflow).toBe('ellipsis')
})

// Measured in Chromium, the two drawn pieces of a name are blocks: the row
// was named « n otes.txt », and its innerText read « n\notes.txt ». jsdom
// makes no block of a flex item: what a person gets is judged by the DOM, the
// whole name one text open to assistive technology, the pieces hidden.
it('reads a file name of the Files tab whole, its two drawn pieces hidden from assistive technology', async () => {
  const file: Attachment = {
    kind: 'file',
    name: 'notes.txt',
    mimeType: 'text/plain',
    size: 1000,
    isEncrypted: false,
    dimensions: null,
    duration: null
  }
  const repository = new InMemoryChatRepository({
    messages: { '!r': [aMessage({ id: '$n', text: '', attachment: file })] }
  })
  renderInChatApp(<SharedContent roomId="!r" tab="files" />, repository)

  const row = await screen.findByTestId('shared-file')

  const whole = within(row).getByText('notes.txt')
  expect(isHiddenFromReaders(whole)).toBe(false)
  expect(isHiddenFromReaders(within(row).getByText('n'))).toBe(true)
  expect(isHiddenFromReaders(within(row).getByText('otes.txt'))).toBe(true)
  expect(exposedText(row)).toContain('notes.txt')
})

// The menu of a right click on a tile is just there at the pointer, as a
// context menu: no motion (D633).
it('opens the menu of a right click on a tile at once', async () => {
  // jsdom lays nothing out: a menu as tall as a real one
  jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
  const repository = new InMemoryChatRepository({
    messages: { '!r': [aMessage({ id: '$v', text: '', attachment: clip })] }
  })
  renderInChatApp(<SharedContent roomId="!r" tab="media" />, repository)

  fireEvent.contextMenu(
    await screen.findByRole('button', { name: 'clip.mp4' }),
    {
      clientX: 40,
      clientY: 40
    }
  )

  const item = await screen.findByTestId('shared-media-open')
  expect(longestFadeOrMove(withAncestors(item))).toBe(0)
})
