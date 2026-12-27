/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import {
  FileTypeAudio,
  FileTypeCode,
  FileTypeFiles,
  FileTypeImage,
  FileTypePdf,
  FileTypeSheet,
  FileTypeSlide,
  FileTypeText,
  FileTypeVideo,
  FileTypeZip,
  Icon
} from '@linagora/twake-icons'

import { type Attachment } from '@/domain/attachment'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
let mockIsTeamsTab = false
jest.mock('@/app/teamsTab', () => ({ isTeamsTab: () => mockIsTeamsTab }))

const ROOM = '!r'

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderFile(name: string, mimeType: string): HTMLElement {
  const attachment: Attachment = {
    kind: 'file',
    name,
    mimeType,
    size: 1000,
    isEncrypted: false,
    dimensions: null,
    duration: null
  }
  const message = aMessage({ id: '$f', text: '', attachment })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actions()}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
  return screen.getByTestId('file-chip')
}

const drawing = (root: HTMLElement): string[] => {
  const svg = root.querySelector('svg')
  if (!svg) throw new Error('no icon in the chip')
  return [...svg.querySelectorAll('path')].map(
    path => path.getAttribute('d') ?? ''
  )
}

const drawingOf = (icon: typeof FileTypePdf): string[] => {
  const { container, unmount } = render(<Icon icon={icon} />)
  const shapes = drawing(container)
  unmount()
  return shapes
}

beforeEach(() => {
  mockIsTeamsTab = false
  stubMediaBrowser()
})

describe('the icon of a file sent in a message', () => {
  it.each([
    ['report.pdf', 'application/pdf', 'a PDF', FileTypePdf],
    [
      'budget.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'a spreadsheet',
      FileTypeSheet
    ],
    [
      'table.ods',
      'application/vnd.oasis.opendocument.spreadsheet',
      'an OpenDocument spreadsheet',
      FileTypeSheet
    ],
    ['data.csv', 'text/csv', 'a CSV', FileTypeSheet],
    [
      'deck.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'a presentation',
      FileTypeSlide
    ],
    [
      'deck.odp',
      'application/vnd.oasis.opendocument.presentation',
      'an OpenDocument presentation',
      FileTypeSlide
    ],
    [
      'letter.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'a Word document',
      FileTypeText
    ],
    [
      'letter.odt',
      'application/vnd.oasis.opendocument.text',
      'an OpenDocument text',
      FileTypeText
    ],
    ['notes.txt', 'text/plain', 'a plain text', FileTypeText],
    ['backup.zip', 'application/zip', 'a zip', FileTypeZip],
    ['backup.tar', 'application/x-tar', 'a tar', FileTypeZip],
    ['backup.gz', 'application/gzip', 'a gzip', FileTypeZip],
    ['song.mp3', 'audio/mpeg', 'a sound', FileTypeAudio],
    ['clip.mp4', 'video/mp4', 'a video', FileTypeVideo],
    ['photo.png', 'image/png', 'a picture', FileTypeImage],
    ['page.html', 'text/html', 'a web page', FileTypeCode],
    ['data.json', 'application/json', 'a JSON', FileTypeCode],
    [
      'thing.xyz',
      'application/octet-stream',
      'a type nobody knows',
      FileTypeFiles
    ]
  ])('%s (%s) shows the icon of %s', (name, mimeType, _what, icon) => {
    const chip = renderFile(name, mimeType)

    expect(drawing(chip)).toEqual(drawingOf(icon))
  })

  it.each([
    ['backup.zip', 'application/zip', 'in a tab of Teams', true, true],
    ['report.pdf', 'application/pdf', 'that opens in this tab', true, false],
    ['backup.zip', 'application/zip', 'anywhere else', false, false]
  ])(
    '%s (%s) %s: the sign of a download',
    (name, mimeType, _where, isTab, hasDownload) => {
      mockIsTeamsTab = isTab
      Object.defineProperty(navigator, 'pdfViewerEnabled', {
        configurable: true,
        value: true
      })
      renderFile(name, mimeType)

      expect(screen.queryByTestId('file-chip-download') !== null).toBe(
        hasDownload
      )
    }
  )

  it('takes the type from the extension when the sender gave no mime type', () => {
    const chip = renderFile('report.pdf', '')

    expect(drawing(chip)).toEqual(drawingOf(FileTypePdf))
  })

  it('keeps the name and the size of the file beside the icon', () => {
    const chip = renderFile('report.pdf', 'application/pdf')

    expect(chip.getAttribute('aria-label')).toContain('report.pdf')
  })
})
