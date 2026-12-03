/** @jest-environment jsdom */
import { fireEvent, render, screen, within } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer, type ComposerProps } from './Composer'

const theme = createTheme({ cssVariables: true })

type Attachments = NonNullable<ComposerProps['attachments']>

const photo = {
  id: 'a',
  name: 'photo.png',
  kind: 'image' as const,
  src: 'blob:photo'
}
const clip = {
  id: 'b',
  name: 'clip.mp4',
  kind: 'video' as const,
  src: 'blob:clip'
}
const notes = {
  id: 'c',
  name: 'notes.txt',
  kind: 'file' as const,
  src: null
}

function strip(
  items: Attachments['items'],
  handlers: Partial<Pick<Attachments, 'onOpen' | 'onRemove'>> = {}
): Attachments {
  return {
    items,
    openLabel: name => `Open ${name}`,
    removeLabel: name => `Remove ${name}`,
    onOpen: jest.fn(),
    onRemove: jest.fn(),
    ...handlers
  }
}

function renderComposer(props: Partial<ComposerProps> = {}): void {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

const typeInto = (value: string): void => {
  const field = screen.getByRole('textbox', { name: 'Message' })
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

function nth<T>(items: T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new Error(`no item at ${String(index)}`)
  return item
}

describe('Composer, files waiting to be sent', () => {
  it('shows nothing above the field while no file waits', () => {
    renderComposer({ attachments: strip([]) })

    expect(screen.queryByTestId('composer-attachments')).toBeNull()
  })

  it('shows one tile per file, above the text field', () => {
    renderComposer({ attachments: strip([photo, clip, notes]) })

    const tiles = screen.getAllByTestId('composer-attachment')
    expect(tiles).toHaveLength(3)
    const field = screen.getByRole('textbox', { name: 'Message' })
    expect(
      screen
        .getByTestId('composer-attachments')
        .compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('shows an image as a picture and a video as a frame', () => {
    renderComposer({ attachments: strip([photo, clip]) })

    const tiles = screen.getAllByTestId('composer-attachment')
    const imageTile = nth(tiles, 0)
    const videoTile = nth(tiles, 1)
    expect(within(imageTile).getByRole('img').getAttribute('src')).toBe(
      'blob:photo'
    )
    expect(videoTile.querySelector('video')?.getAttribute('src')).toContain(
      'blob:clip'
    )
  })

  it('shows a file that is not a picture with its name', () => {
    renderComposer({ attachments: strip([notes]) })

    const tile = screen.getByTestId('composer-attachment')
    expect(tile.textContent).toContain('notes.txt')
    expect(tile.querySelector('img, video')).toBeNull()
  })

  it('keeps every tile the same size whatever the file', () => {
    renderComposer({ attachments: strip([photo, notes]) })

    const tiles = screen.getAllByTestId('composer-attachment')
    const a = nth(tiles, 0)
    const b = nth(tiles, 1)
    const size = (el: HTMLElement): string[] => {
      const style = getComputedStyle(el)
      return [style.width, style.height]
    }
    expect(size(a)).toEqual(size(b))
    expect(size(a)[0]).not.toBe('')
  })

  it('removes a file with its cross, and sends nothing', () => {
    const onRemove = jest.fn()
    const onSend = jest.fn()
    renderComposer({ onSend, attachments: strip([photo, notes], { onRemove }) })

    fireEvent.click(screen.getByRole('button', { name: 'Remove notes.txt' }))

    expect(onRemove).toHaveBeenCalledWith('c')
    expect(onSend).not.toHaveBeenCalled()
  })

  it.each([
    ['an image', photo, 'a'],
    ['a video', clip, 'b']
  ])('opens %s in the viewer when its tile is pressed', (_, file, id) => {
    const onOpen = jest.fn()
    renderComposer({ attachments: strip([file], { onOpen }) })

    fireEvent.click(screen.getByRole('button', { name: `Open ${file.name}` }))

    expect(onOpen).toHaveBeenCalledWith(id)
  })

  it('shows a file as an icon and its name, with no button to open it', () => {
    renderComposer({ attachments: strip([notes]) })

    const tile = screen.getByTestId('composer-attachment')
    expect(tile.textContent).toContain('notes.txt')
    expect(tile.querySelector('svg')).toBeTruthy()
    expect(within(tile).queryByTestId('composer-attachment-open')).toBeNull()
    // Only the cross is a button
    expect(within(tile).getAllByRole('button')).toHaveLength(1)
  })

  it('shows an image with its source as a button that opens it, its name on the picture', () => {
    renderComposer({ attachments: strip([photo]) })

    const tile = screen.getByTestId('composer-attachment')
    const open = within(tile).getByTestId('composer-attachment-open')
    expect(open.getAttribute('aria-label')).toBe('Open photo.png')
    expect(within(open).getByRole('img').getAttribute('src')).toBe('blob:photo')
    expect(open.textContent).toContain('photo.png')
  })

  it('shows a file as a file even if it carries a source', () => {
    renderComposer({
      attachments: strip([{ ...notes, src: 'blob:notes' }])
    })

    const tile = screen.getByTestId('composer-attachment')
    expect(within(tile).queryByTestId('composer-attachment-open')).toBeNull()
    expect(tile.querySelector('img, video')).toBeNull()
  })

  it('offers no viewer for a file that is neither a picture nor a video', () => {
    renderComposer({ attachments: strip([notes]) })

    expect(screen.queryByRole('button', { name: 'Open notes.txt' })).toBeNull()
  })

  it('lets a file go without a caption: Send is there with an empty field', () => {
    const onSend = jest.fn()
    renderComposer({ onSend, attachments: strip([photo]) })

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledWith('', expect.anything())
  })

  it('sends the text of the field with the files', () => {
    const onSend = jest.fn()
    renderComposer({ onSend, attachments: strip([photo]) })
    typeInto('Our new office')

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledWith('Our new office', expect.anything())
  })

  it('shows no Send for an empty field and no file', () => {
    renderComposer({ attachments: strip([]) })

    expect(screen.queryByTestId('composer-send')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
  })

  it('shows Send, enabled, as soon as a file waits, with an empty field', () => {
    renderComposer({ attachments: strip([photo]) })

    expect(
      screen.getByTestId<HTMLButtonElement>('composer-send').disabled
    ).toBe(false)
  })
})

// D632: a file name is cut in its middle, its end kept in view (the extension
// tells files apart). In the 72 px tile that end is the last 5 characters
// (8 left 5 px to the start: no ellipsis fitted and `IMG_0042.HEIC` read
// « I042.HEIC »); the chip of a message, the outgoing attachment and the
// Files tab keep 8. Worst data: a name of 200 characters.
describe('Composer, a long name of a file waiting', () => {
  const LONG = `${'quarterly-report-'.repeat(11)}final-2025.pdf`
  const KEPT = '5.pdf'
  const START = LONG.slice(0, -5)

  const drawn = (item: Attachments['items'][number]): HTMLElement => {
    renderComposer({ attachments: strip([item]) })
    return screen.getByTestId('composer-attachment')
  }

  it('keeps the last 5 characters of a file name whole and cuts its start under an ellipsis', () => {
    const tile = drawn({ id: 'l', name: LONG, kind: 'file', src: null })

    const end = within(tile).getByText(KEPT)
    expect(getComputedStyle(end).flexShrink).toBe('0')
    const start = within(tile).getByText(START)
    expect(getComputedStyle(start).textOverflow).toBe('ellipsis')
    expect(getComputedStyle(start).overflow).toBe('hidden')
  })

  it('keeps the last 5 characters of a 13-character name in a part that never shrinks, its start in the other', () => {
    // The start needs room for its ellipsis: IMG_0042.HEIC is not « I042.HEIC »
    const tile = drawn({
      id: 's',
      name: 'IMG_0042.HEIC',
      kind: 'file',
      src: null
    })

    const end = within(tile).getByText('.HEIC')
    expect(getComputedStyle(end).flexShrink).toBe('0')
    const start = within(tile).getByText('IMG_0042')
    expect(getComputedStyle(start).textOverflow).toBe('ellipsis')
    expect(getComputedStyle(start).flexShrink).not.toBe('0')
  })

  it('reads the whole name once to assistive technology', () => {
    const tile = drawn({
      id: 's',
      name: 'IMG_0042.HEIC',
      kind: 'file',
      src: null
    })

    expect(within(tile).getAllByText('IMG_0042.HEIC')).toHaveLength(1)
    expect(
      within(tile).getByText('IMG_0042.HEIC').getAttribute('aria-hidden')
    ).toBeNull()
    expect(
      within(tile).getByText('IMG_0042').closest('[aria-hidden]')
    ).not.toBeNull()
  })

  it('keeps the whole name in the page', () => {
    const tile = drawn({ id: 'l', name: LONG, kind: 'file', src: null })

    expect(tile.textContent).toContain(LONG)
  })

  it('keeps the end of the name on the foot of a picture too', () => {
    const tile = drawn({ id: 'l', name: LONG, kind: 'image', src: 'blob:l' })

    const end = within(tile).getByText(KEPT)
    expect(getComputedStyle(end).flexShrink).toBe('0')
  })

  it('keeps .HEIC apart from IMG_0042 on the foot of a picture', () => {
    const tile = drawn({
      id: 'h',
      name: 'IMG_0042.HEIC',
      kind: 'image',
      src: 'blob:h'
    })

    expect(getComputedStyle(within(tile).getByText('.HEIC')).flexShrink).toBe(
      '0'
    )
    expect(within(tile).getByText('IMG_0042')).toBeTruthy()
  })
})

// A picture the browser cannot decode (a HEIC outside Safari) would show a
// broken image, and open an empty viewer. It falls back to the tile of any
// other file: its icon and its name (useStagedFiles stages every image/*).
describe('Composer, a picture the browser cannot decode', () => {
  const heic = {
    id: 'h',
    name: 'IMG_0042.HEIC',
    kind: 'image' as const,
    src: 'blob:heic'
  }

  it('shows the tile of a file, its name, instead of a broken image', () => {
    renderComposer({ attachments: strip([heic]) })
    const tile = screen.getByTestId('composer-attachment')
    fireEvent.error(tile.querySelector('img') ?? tile)

    expect(tile.querySelector('img')).toBeNull()
    expect(tile.textContent).toContain('IMG_0042.HEIC')
  })

  it('keeps .HEIC in the part that never shrinks and IMG_0042 in the other', () => {
    renderComposer({ attachments: strip([heic]) })
    const tile = screen.getByTestId('composer-attachment')
    fireEvent.error(tile.querySelector('img') ?? tile)

    expect(getComputedStyle(within(tile).getByText('.HEIC')).flexShrink).toBe(
      '0'
    )
    expect(within(tile).getByText('IMG_0042')).toBeTruthy()
  })

  it('opens no viewer from it: nothing to press but the cross', () => {
    const onOpen = jest.fn()
    renderComposer({ attachments: strip([heic], { onOpen }) })
    const tile = screen.getByTestId('composer-attachment')
    fireEvent.error(tile.querySelector('img') ?? tile)

    expect(
      screen.queryByRole('button', { name: 'Open IMG_0042.HEIC' })
    ).toBeNull()
    fireEvent.click(tile)
    expect(onOpen).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'Remove IMG_0042.HEIC' })
    ).toBeTruthy()
  })

  it('leaves a picture that loads as it was: it still opens', () => {
    const onOpen = jest.fn()
    renderComposer({ attachments: strip([photo], { onOpen }) })
    const image = screen.getByRole('img', { name: 'photo.png' })
    fireEvent.load(image)

    fireEvent.click(screen.getByRole('button', { name: 'Open photo.png' }))
    expect(onOpen).toHaveBeenCalledWith('a')
  })
})
