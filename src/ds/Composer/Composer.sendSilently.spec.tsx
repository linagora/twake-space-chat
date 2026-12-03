/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { longestFadeOrMove, withAncestors } from '@/test/motion'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })
const ENTRY = 'Send without sound'

const typeInto = (field: HTMLElement, value: string): void => {
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

const renderComposer = (
  props: Partial<Parameters<typeof Composer>[0]> = {}
): void => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        sendSilentLabel={ENTRY}
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
// By test id: while the menu is open the page behind it is hidden from roles
const sendButton = (): HTMLElement => screen.getByTestId('composer-send')

// Issue #1185, PR A: a menu on the Send button. Right click, long press and
// the keyboard open it (never the mouse alone); its one entry sends the
// message with the silent choice. `onSend(text, picked, { isSilent: true })`;
// a normal send keeps its two arguments.
describe.each(['new', 'classic'] as const)(
  'Composer, send without sound (%s layout)',
  layout => {
    it('offers « Send without sound » on a right click of Send', () => {
      renderComposer({ layout })
      typeInto(field(), 'late news')

      expect(screen.queryByRole('menuitem', { name: ENTRY })).toBeNull()
      fireEvent.contextMenu(sendButton())

      expect(screen.getByRole('menu')).toBeTruthy()
      expect(screen.getByRole('menuitem', { name: ENTRY })).toBeTruthy()
    })

    it('offers it on a long press of Send, and not on a short tap', () => {
      jest.useFakeTimers()
      try {
        renderComposer({ layout })
        typeInto(field(), 'late news')

        fireEvent.pointerDown(sendButton())
        act(() => {
          jest.advanceTimersByTime(100)
        })
        fireEvent.pointerUp(sendButton())
        act(() => {
          jest.advanceTimersByTime(1000)
        })
        expect(screen.queryByRole('menuitem', { name: ENTRY })).toBeNull()

        fireEvent.pointerDown(sendButton())
        act(() => {
          jest.advanceTimersByTime(1000)
        })
        expect(screen.getByRole('menuitem', { name: ENTRY })).toBeTruthy()
      } finally {
        jest.useRealTimers()
      }
    })

    it('offers it from the keyboard: the menu key, or Shift+F10, on Send', () => {
      renderComposer({ layout })
      typeInto(field(), 'late news')

      sendButton().focus()
      fireEvent.keyDown(sendButton(), { key: 'ContextMenu' })
      expect(screen.getByRole('menuitem', { name: ENTRY })).toBeTruthy()

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
      expect(screen.queryByRole('menuitem', { name: ENTRY })).toBeNull()

      sendButton().focus()
      fireEvent.keyDown(sendButton(), { key: 'F10', shiftKey: true })
      expect(screen.getByRole('menuitem', { name: ENTRY })).toBeTruthy()
    })

    it('sends the message with the silent choice, and empties the field only then', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      const input = field()
      typeInto(input, 'late news')

      fireEvent.contextMenu(sendButton())
      expect(onSend).not.toHaveBeenCalled()
      expect(input.textContent).toBe('late news')

      fireEvent.click(screen.getByRole('menuitem', { name: ENTRY }))

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('late news', [], { isSilent: true })
      expect(input.textContent).toBe('')
      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('keeps the draft and sends nothing when the menu is dismissed', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      const input = field()
      typeInto(input, 'late news')

      fireEvent.contextMenu(sendButton())
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

      expect(onSend).not.toHaveBeenCalled()
      expect(input.textContent).toBe('late news')
    })

    it('sends a normal message with the sound: a click on Send, no silent choice', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      typeInto(field(), 'hello')

      fireEvent.click(sendButton())

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend.mock.calls[0]).toEqual(['hello', []])
    })

    it('has no Send button to open it on while there is nothing to send', () => {
      renderComposer({
        layout,
        voice: { label: 'Record', onClick: () => undefined }
      })

      fireEvent.contextMenu(screen.getByRole('button', { name: 'Record' }))

      expect(screen.queryByRole('menu')).toBeNull()
      expect(screen.queryByRole('menuitem', { name: ENTRY })).toBeNull()
    })

    it('closes the menu, and sends nothing, when the text is wiped meanwhile', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      const input = field()
      typeInto(input, 'late news')
      fireEvent.contextMenu(sendButton())

      typeInto(input, '')

      expect(screen.queryByRole('menuitem', { name: ENTRY })).toBeNull()
      expect(onSend).not.toHaveBeenCalled()
    })
  }
)

const longPress = (): void => {
  fireEvent.pointerDown(sendButton())
  act(() => {
    jest.advanceTimersByTime(1000)
  })
}

/** A touch of the finger on Send, at `x` (jsdom's pointer events carry no place). */
const touch = (type: string, x: number): void => {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 0 })
  Object.defineProperty(event, 'pointerType', { value: 'touch' })
  act(() => {
    sendButton().dispatchEvent(event)
  })
}

describe.each(['new', 'classic'] as const)(
  'Composer, the menu of Send, edges (%s layout)',
  layout => {
    beforeEach(() => {
      jest.useFakeTimers()
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it('sends nothing on the click that ends a long press', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      typeInto(field(), 'late news')

      longPress()
      fireEvent.pointerUp(sendButton())
      fireEvent.click(sendButton())

      expect(onSend).not.toHaveBeenCalled()
    })

    // As watchLongPress of the rows (10 px): a finger that moves is scrolling
    // or dragging, not asking for the menu
    it.each([
      ['more than 10 px: no menu', 25, false],
      ['10 px or less: the menu opens', 8, true]
    ])('after a touch that moved %s', (_name, move, isOpen) => {
      renderComposer({ layout })
      typeInto(field(), 'late news')

      touch('pointerdown', 100)
      touch('pointermove', 100 + move)
      act(() => {
        jest.advanceTimersByTime(1000)
      })

      expect(screen.queryByRole('menu') !== null).toBe(isOpen)
    })

    it('sends on the next click when a long press ended without a click', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      typeInto(field(), 'late news')
      longPress()
      // The finger slid away: no click comes for that press
      fireEvent.pointerCancel(sendButton())
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
      act(() => {
        jest.advanceTimersByTime(2000)
      })

      fireEvent.click(sendButton())

      expect(onSend).toHaveBeenCalledTimes(1)
    })

    it('sends again on a short press after a long press', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend })
      typeInto(field(), 'late news')
      longPress()
      fireEvent.pointerUp(sendButton())
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

      fireEvent.pointerDown(sendButton())
      fireEvent.pointerUp(sendButton())
      fireEvent.click(sendButton())

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend.mock.calls[0]).toEqual(['late news', []])
    })

    it.each(['pointerLeave', 'pointerCancel'] as const)(
      'is no long press once the pointer ends with %s',
      event => {
        renderComposer({ layout })
        typeInto(field(), 'late news')

        fireEvent.pointerDown(sendButton())
        act(() => {
          jest.advanceTimersByTime(300)
        })
        fireEvent[event](sendButton())
        act(() => {
          jest.advanceTimersByTime(1000)
        })

        expect(screen.queryByRole('menu')).toBeNull()
      }
    )

    it.each([
      ['F10 alone', { key: 'F10' }],
      ['Shift+F9', { key: 'F9', shiftKey: true }],
      ['Shift+Enter', { key: 'Enter', shiftKey: true }]
    ])('does not open on %s', (_name, key) => {
      renderComposer({ layout })
      typeInto(field(), 'late news')

      fireEvent.keyDown(sendButton(), key)

      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('opens no menu while the message cannot be sent (composer disabled)', () => {
      renderComposer({ layout, disabled: true, initialText: 'late news' })

      fireEvent.contextMenu(sendButton())
      fireEvent.keyDown(sendButton(), { key: 'ContextMenu' })
      fireEvent.keyDown(sendButton(), { key: 'F10', shiftKey: true })
      longPress()

      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('has no menu on Send, and says none, without a label for its entry', () => {
      renderComposer({ layout, sendSilentLabel: undefined })
      typeInto(field(), 'late news')

      expect(sendButton().getAttribute('aria-haspopup')).toBeNull()
      fireEvent.contextMenu(sendButton())
      fireEvent.keyDown(sendButton(), { key: 'ContextMenu' })
      longPress()
      expect(screen.queryByRole('menu')).toBeNull()
    })

    // Nothing to open: the touch is a plain tap, however long it was held
    it('sends on the click that ends a long touch when Send offers no menu', () => {
      const onSend = jest.fn()
      renderComposer({ layout, onSend, sendSilentLabel: undefined })
      typeInto(field(), 'late news')

      touch('pointerdown', 100)
      act(() => {
        jest.advanceTimersByTime(600)
      })
      touch('pointerup', 100)
      fireEvent.click(sendButton())

      expect(screen.queryByRole('menu')).toBeNull()
      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend.mock.calls[0]).toEqual(['late news', []])
    })

    it('announces the menu on Send when it is offered', () => {
      renderComposer({ layout })
      typeInto(field(), 'late news')

      expect(sendButton().getAttribute('aria-haspopup')).toBe('menu')
    })
  }
)

// The classic layout keeps Send, disabled, on an empty text
it('opens no menu on the Send of an empty text', () => {
  jest.useFakeTimers()
  try {
    renderComposer({ layout: 'classic' })

    fireEvent.contextMenu(sendButton())
    fireEvent.keyDown(sendButton(), { key: 'ContextMenu' })
    fireEvent.keyDown(sendButton(), { key: 'F10', shiftKey: true })
    longPress()

    expect(screen.queryByRole('menu')).toBeNull()
  } finally {
    jest.useRealTimers()
  }
})

// Opened by a right click, the menu of Send is just there, as a context menu;
// nothing moves (D633).
describe('Composer, the menu of Send, its motion', () => {
  beforeEach(() => {
    // jsdom lays nothing out: a menu as tall as a real one
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(300)
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('opens at once on a right click of Send', () => {
    renderComposer()
    typeInto(field(), 'late news')

    fireEvent.contextMenu(sendButton())

    const entry = screen.getByRole('menuitem', { name: ENTRY })
    expect(longestFadeOrMove(withAncestors(entry))).toBe(0)
  })

  it('opens with its motion on a long press of Send', () => {
    jest.useFakeTimers()
    try {
      renderComposer()
      typeInto(field(), 'late news')

      fireEvent.pointerDown(sendButton())
      act(() => {
        jest.advanceTimersByTime(1000)
      })

      const entry = screen.getByRole('menuitem', { name: ENTRY })
      expect(longestFadeOrMove(withAncestors(entry))).toBeGreaterThan(0)
    } finally {
      jest.useRealTimers()
    }
  })
})
