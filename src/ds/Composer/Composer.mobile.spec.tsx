/** @jest-environment jsdom */
// The composer on a phone (below 769 px), `new` layout, as the designer's
// Figma « mobile modern composer » draws it (Clément, 2026-12-09): idle and
// empty it is one row, « + », the field, the microphone; focused, or holding a
// text, a file or a reply, it is the full composer (text on top, the row of
// tools under it). From 769 px up, nothing changes.
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { Composer, type ComposerProps } from './Composer'

const everyMedia = {
  matches: true,
  addListener: () => undefined,
  removeListener: () => undefined,
  addEventListener: () => undefined,
  removeEventListener: () => undefined
}

const formatting = {
  label: 'Formatting',
  labelFor: (format: string) => format,
  codeLabel: 'Code',
  removeCodeLabel: 'Remove the code block',
  linkDialog: {
    title: 'Add a link',
    textLabel: 'Text',
    urlLabel: 'Address',
    invalidLabel: 'Not a web address',
    confirmLabel: 'Add',
    cancelLabel: 'Cancel'
  }
}

const scribe = {
  label: 'Scribe',
  optionsLabel: 'Scribe options',
  options: [{ name: 'correct-grammar' }],
  labelFor: (name: string) => name,
  iconFor: () => null,
  onPick: () => Promise.resolve('')
}

const emoji = {
  buttonLabel: 'Emoji',
  picker: () => <input aria-label="Search emoji" />
}

const everything = (): Partial<ComposerProps> => ({
  onAttach: () => undefined,
  voice: { label: 'Record', onClick: () => undefined },
  formatting,
  scribe,
  emoji,
  scheduled: { label: 'Scheduled messages', onClick: () => undefined }
})

/** The two text colours of the theme, as the browser computes them. */
function Probes(): ReactElement {
  const theme = useTheme()
  // The theme draws its colours with CSS variables: compare what it names
  const { palette } = theme.vars
  return (
    <>
      <i data-testid="primary" style={{ color: palette.text.primary }} />
      <i data-testid="secondary" style={{ color: palette.text.secondary }} />
    </>
  )
}

const renderComposer = (props: Partial<ComposerProps> = {}): void => {
  renderWithTheme(
    <>
      <Probes />
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={() => undefined}
        {...everything()}
        {...props}
      />
    </>
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name })
const hasButton = (name: string): boolean =>
  screen.queryByRole('button', { name }) !== null
const colourOf = (node: Element): string => getComputedStyle(node).color

const TOOLS = ['Scribe', 'Formatting', 'Emoji', 'Scheduled messages']

const expectCollapsed = (): void => {
  expect(hasButton('Attach')).toBe(true)
  expect(field()).toBeTruthy()
  expect(hasButton('Record')).toBe(true)
  for (const name of TOOLS) expect(hasButton(name)).toBe(false)
}

/** `trailing`: the microphone while there is nothing to send, else Send. */
const expectExpanded = (trailing = 'Record'): void => {
  for (const name of ['Attach', 'Scribe', 'Formatting', 'Emoji', trailing])
    expect(hasButton(name)).toBe(true)
}

const focusField = (): void => {
  act(() => {
    field().focus()
  })
}
const blurField = (): void => {
  act(() => {
    field().blur()
  })
}
const typeInto = (value: string): void => {
  focusField()
  const input = field()
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
}

const photo = {
  id: 'a',
  name: 'photo.png',
  kind: 'image' as const,
  src: 'blob:photo'
}
const attachments = {
  items: [photo],
  openLabel: (name: string) => `Open ${name}`,
  removeLabel: (name: string) => `Remove ${name}`,
  onOpen: () => undefined,
  onRemove: () => undefined
}

describe('Composer on a phone', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  describe('collapsed', () => {
    it('is one row: « + », the field and the microphone, no other tool', () => {
      renderComposer()

      expectCollapsed()
    })

    it('is one row when the app passes no reply or edit (context null), idle and after focus then blur', async () => {
      renderComposer({ context: null })

      expectCollapsed()

      focusField()
      await waitFor(expectExpanded)
      blurField()

      await waitFor(expectCollapsed)
    })

    it('shows the placeholder « Message » in its field', () => {
      renderComposer()

      expect(field().getAttribute('aria-label')).toBe('Message')
    })
  })

  describe('expanded', () => {
    it('shows the whole row of tools as soon as the field is focused', async () => {
      renderComposer()

      focusField()

      await waitFor(expectExpanded)
    })

    it('puts the field above the row of tools', async () => {
      renderComposer()

      focusField()

      await waitFor(() => {
        expect(
          field().compareDocumentPosition(button('Emoji')) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy()
      })
    })

    it('collapses again when the focus leaves an empty composer', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)

      blurField()

      await waitFor(expectCollapsed)
    })

    it('stays expanded while there is text, even without the focus', async () => {
      renderComposer()
      typeInto('hello')

      blurField()

      await act(() => Promise.resolve())
      expectExpanded('Send')
    })

    it('collapses once the text is erased and the focus is gone', async () => {
      renderComposer()
      typeInto('hello')
      typeInto('')
      blurField()

      await waitFor(expectCollapsed)
    })

    it('stays expanded while a file waits, without the focus', async () => {
      renderComposer({ attachments })

      await act(() => Promise.resolve())
      expectExpanded('Send')
    })

    it('stays expanded while it replies or edits, without the focus', async () => {
      renderComposer({
        context: {
          title: 'Replying to Pierre',
          text: 'Hi',
          cancelLabel: 'Cancel reply',
          onCancel: () => undefined
        }
      })

      await act(() => Promise.resolve())
      expectExpanded()
    })

    it('starts expanded when it opens on a draft', () => {
      renderComposer({ initialText: 'a draft' })

      expectExpanded('Send')
    })
  })

  describe('pressing a tool of the expanded row', () => {
    // On iOS a tapped button takes no focus: the field blurs with no
    // relatedTarget, and the click follows the blur.
    it('opens the emoji picker though the blur of the field comes first', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)
      const tool = button('Emoji')

      fireEvent.pointerDown(tool)
      fireEvent.mouseDown(tool)
      blurField()
      fireEvent.click(tool)

      expect(await screen.findByLabelText('Search emoji')).toBeTruthy()
    })

    it('unfolds the formats though the blur of the field comes first', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)
      const tool = button('Formatting')

      fireEvent.pointerDown(tool)
      blurField()
      fireEvent.click(tool)

      await waitFor(() => {
        expect(button('Formatting').getAttribute('aria-expanded')).toBe('true')
      })
    })
  })

  describe('icons', () => {
    it('are drawn with the primary text colour once expanded', async () => {
      renderComposer()
      focusField()
      await waitFor(expectExpanded)

      const primary = colourOf(screen.getByTestId('primary'))
      expect(primary).not.toBe(colourOf(screen.getByTestId('secondary')))
      for (const name of ['Attach', 'Scribe', 'Formatting', 'Emoji', 'Record'])
        expect(colourOf(button(name))).toBe(primary)
    })

    it('are drawn with the primary text colour while collapsed', () => {
      renderComposer()

      const primary = colourOf(screen.getByTestId('primary'))
      for (const name of ['Attach', 'Record'])
        expect(colourOf(button(name))).toBe(primary)
    })
  })

  describe('classic layout', () => {
    it('is not collapsed: its Scribe icon shows without the focus', () => {
      renderComposer({ layout: 'classic' })

      expect(hasButton('Scribe')).toBe(true)
    })
  })
})

describe('Composer from 769 px up', () => {
  it('shows every tool without the focus', () => {
    renderComposer()

    expectExpanded()
    expect(screen.getByTestId('composer-bar')).toBeTruthy()
  })

  it('keeps the secondary text colour on its icons', () => {
    renderComposer()

    expect(colourOf(button('Emoji'))).toBe(
      colourOf(screen.getByTestId('secondary'))
    )
  })
})
