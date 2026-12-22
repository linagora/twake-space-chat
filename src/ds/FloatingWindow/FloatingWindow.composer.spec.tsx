/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { Composer, type ComposerProps } from '@/ds/Composer/Composer'
import { renderWithTheme } from '@/test/renderWithTheme'
import { asTouchScreen, DESKTOP, restoreScreen } from '@/test/touchScreen'

import { FloatingWindow, FloatingWindowStack } from './FloatingWindow'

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
  emoji
})

function Thread(props: Partial<ComposerProps>): ReactElement {
  return (
    <>
      <button type="button">Outside</button>
      <FloatingWindowStack>
        <FloatingWindow
          label="Thread"
          header={<h2>Thread</h2>}
          isMinimized={false}
        >
          <button type="button">React to the reply</button>
          <Composer
            placeholder="Message"
            attachLabel="Attach"
            sendLabel="Send"
            onSend={() => undefined}
            {...everything()}
            {...props}
          />
        </FloatingWindow>
      </FloatingWindowStack>
    </>
  )
}

const renderThread = (props: Partial<ComposerProps> = {}): void => {
  renderWithTheme(<Thread {...props} />)
}
const renderRoom = (props: Partial<ComposerProps> = {}): void => {
  renderWithTheme(
    <Composer
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      onSend={() => undefined}
      {...everything()}
      {...props}
    />
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
const has = (name: string): boolean =>
  screen.queryByRole('button', { name }) !== null
const TOOLS = ['Scribe', 'Formatting', 'Emoji']

const expectOneRow = (): void => {
  expect(has('Attach')).toBe(true)
  expect(has('Record')).toBe(true)
  for (const name of TOOLS) expect(has(name)).toBe(false)
}
const expectExpanded = (): void => {
  for (const name of ['Attach', ...TOOLS]) expect(has(name)).toBe(true)
}

const focusField = (): void => {
  act(() => {
    field().focus()
  })
}
const blurField = (to?: HTMLElement): void => {
  act(() => {
    if (to) to.focus()
    else field().blur()
  })
}
const clickField = (): void => {
  fireEvent.pointerDown(field())
  fireEvent.mouseDown(field())
  focusField()
  fireEvent.pointerUp(field())
  fireEvent.click(field())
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

beforeEach(() => {
  asTouchScreen(DESKTOP)
})
afterEach(() => {
  restoreScreen()
  jest.useRealTimers()
})

describe.each(['new', 'compact'] as const)(
  'the composer of a thread window on a wide page, layout %s',
  layout => {
    it('is the phone composer: one row with « + », the field and the microphone', () => {
      renderThread({ layout })

      expectOneRow()
    })

    it('expands at once on a click in its field, with no wait for a keyboard', () => {
      jest.useFakeTimers()
      renderThread({ layout })
      expectOneRow()

      clickField()

      expectExpanded()
    })

    it('keeps the single row, caret in the field, when the window opens on it', () => {
      renderThread({ layout, focusKey: 'thread-1' })

      expect(document.activeElement).toBe(field())
      expectOneRow()
    })

    it('expands once the user types after the opening focus', () => {
      renderThread({ layout, focusKey: 'thread-1' })
      expectOneRow()

      typeInto('hello')

      expectExpanded()
    })

    it('expands once the user clicks the field after the opening focus', () => {
      renderThread({ layout, focusKey: 'thread-1' })
      expectOneRow()

      clickField()

      expectExpanded()
    })

    it('expands once the user tabs to « + » after the opening focus', () => {
      renderThread({ layout, focusKey: 'thread-1' })
      expectOneRow()

      act(() => {
        screen.getByRole('button', { name: 'Attach' }).focus()
      })

      expectExpanded()
    })

    it('folds back when the focus leaves an empty composer', async () => {
      renderThread({ layout })
      expectOneRow()
      clickField()
      expectExpanded()

      blurField()

      await waitFor(expectOneRow)
    })

    it('stays expanded with text, once the focus is gone', async () => {
      renderThread({ layout })
      expectOneRow()
      typeInto('hello')

      blurField()

      await act(() => Promise.resolve())
      expect(has('Emoji')).toBe(true)
    })

    it('stays expanded while a file waits', async () => {
      renderThread({
        layout,
        attachments: {
          items: [
            { id: 'a', name: 'photo.png', kind: 'image', src: 'blob:photo' }
          ],
          openLabel: (name: string) => `Open ${name}`,
          removeLabel: (name: string) => `Remove ${name}`,
          onOpen: () => undefined,
          onRemove: () => undefined
        }
      })

      await act(() => Promise.resolve())
      expect(has('Emoji')).toBe(true)
    })

    it('stays expanded while it replies', async () => {
      renderThread({
        layout,
        context: {
          title: 'Replying to Pierre',
          text: 'Hi',
          cancelLabel: 'Cancel reply',
          onCancel: () => undefined
        }
      })

      await act(() => Promise.resolve())
      expect(has('Emoji')).toBe(true)
    })

    it('stays expanded while a tool is open, though the field lost the focus', async () => {
      renderThread({ layout })
      expectOneRow()
      clickField()
      const tool = screen.getByRole('button', { name: 'Emoji' })
      fireEvent.pointerDown(tool)
      blurField()
      fireEvent.click(tool)
      await screen.findByLabelText('Search emoji')

      await act(() => Promise.resolve())

      expect(
        screen.queryByRole('button', { name: 'Emoji', hidden: true })
      ).not.toBeNull()
    })

    it('does not fold between the press and the click on a button outside it, folds once the pointer is released', async () => {
      renderThread({ layout })
      expectOneRow()
      clickField()
      const outside = screen.getByRole('button', { name: 'React to the reply' })

      fireEvent.pointerDown(outside)
      fireEvent.mouseDown(outside)
      blurField(outside)
      await act(() => Promise.resolve())

      expectExpanded()

      fireEvent.pointerUp(outside)
      fireEvent.mouseUp(outside)
      fireEvent.click(outside)

      await waitFor(expectOneRow)
    })

    it('folds once the press outside is cancelled, as after a release', async () => {
      renderThread({ layout })
      clickField()
      const outside = screen.getByRole('button', { name: 'React to the reply' })
      fireEvent.pointerDown(outside)
      blurField(outside)
      await act(() => Promise.resolve())
      expectExpanded()

      fireEvent.pointerCancel(outside)

      await waitFor(expectOneRow)
    })

    it('throws nothing and updates nothing late when it unmounts while the pointer is pressed', async () => {
      const errors = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined)
      const { unmount } = renderWithTheme(<Thread layout={layout} />)
      clickField()
      const outside = screen.getByRole('button', { name: 'React to the reply' })
      fireEvent.pointerDown(outside)
      blurField(outside)

      expect(() => {
        unmount()
        fireEvent.pointerUp(document.body)
        fireEvent.pointerCancel(document.body)
      }).not.toThrow()
      await act(() => new Promise(resolve => setTimeout(resolve, 50)))

      expect(errors).not.toHaveBeenCalled()
      errors.mockRestore()
    })

    it('does not blur or fold on a resize of the visual viewport', () => {
      const viewport = Object.assign(new EventTarget(), { height: 800 })
      Object.defineProperty(window, 'visualViewport', {
        value: viewport,
        configurable: true
      })
      renderThread({ layout })
      expectOneRow()
      clickField()

      for (const height of [500, 800, 900]) {
        act(() => {
          viewport.height = height
          viewport.dispatchEvent(new Event('resize'))
        })
      }

      expect(document.activeElement).toBe(field())
      expectExpanded()
    })
  }
)

describe.each(['new', 'compact'] as const)(
  'a composer outside a floating window on a wide page, layout %s',
  layout => {
    it('keeps the desktop composer, tools in view without the focus', () => {
      renderRoom({ layout })

      for (const name of ['Attach', 'Scribe', 'Emoji'])
        expect(has(name)).toBe(true)
    })

    it('keeps the desktop composer after a click in the field and a blur', async () => {
      renderRoom({ layout })
      clickField()
      blurField()

      await act(() => Promise.resolve())

      for (const name of ['Attach', 'Scribe', 'Emoji'])
        expect(has(name)).toBe(true)
    })
  }
)
