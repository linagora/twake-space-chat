/** @jest-environment jsdom */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useState, type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })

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

const RENDERS = 60

// A screen around the composer that renders it again and again, each render
// asking for the next one: a room that settles after a change (the focus of
// the window back, a list of messages and counts updated one after the other)
function Restless(): ReactElement {
  const [renders, setRenders] = useState(0)
  useEffect(() => {
    if (renders > 0 && renders < RENDERS) setRenders(renders + 1)
  }, [renders])
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setRenders(1)
        }}
      >
        Start
      </button>
      <output aria-label="Renders">{renders}</output>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={() => undefined}
        formatting={formatting}
      />
    </>
  )
}

describe('FormatToolbar', () => {
  it('survives a screen that renders the composer many times in a row', async () => {
    render(
      <ThemeProvider theme={theme}>
        <Restless />
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
    await act(async () => {
      screen.getByRole('button', { name: 'Start' }).click()
      await new Promise(resolve => {
        setTimeout(resolve, 200)
      })
    })

    // Still on screen, every render done, its formats there
    expect(screen.getByRole('status', { name: 'Renders' }).textContent).toBe(
      String(RENDERS)
    )
    const toolbar = screen.getByRole('toolbar', {
      name: 'Formatting',
      hidden: true
    })
    expect(
      within(toolbar).getByRole('button', { name: 'bold', hidden: true })
    ).toBeTruthy()
  })
})

describe('FormatToolbar, its keyboard', () => {
  const renderToolbar = (): HTMLElement => {
    render(
      <ThemeProvider theme={theme}>
        <Composer
          placeholder="Message"
          attachLabel="Attach"
          sendLabel="Send"
          onSend={() => undefined}
          formatting={formatting}
        />
      </ThemeProvider>
    )
    // Folded behind « Aa » until it is pressed
    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
    return screen.getByRole('toolbar', { name: 'Formatting' })
  }
  const tabStops = (toolbar: HTMLElement): HTMLElement[] =>
    within(toolbar)
      .getAllByRole('button')
      .filter(button => button.tabIndex === 0)

  it('is one tab stop, on its first format', () => {
    const toolbar = renderToolbar()
    const [first] = within(toolbar).getAllByRole('button')

    expect(tabStops(toolbar)).toEqual([first])
  })

  it('the arrows move the keyboard between its formats, round from one end to the other, the tab stop following', () => {
    const toolbar = renderToolbar()
    const buttons = within(toolbar).getAllByRole('button')
    const [first, second] = buttons
    const last = buttons.at(-1)
    if (!first || !second || !last || buttons.length < 3)
      throw new Error('missing formats')
    act(() => {
      first.focus()
    })

    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(second)
    expect(tabStops(toolbar)).toEqual([second])

    fireEvent.keyDown(second, { key: 'ArrowLeft' })
    fireEvent.keyDown(first, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(last)
    expect(tabStops(toolbar)).toEqual([last])

    fireEvent.keyDown(last, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(first)
  })

  it('Home and End put the keyboard on its first and last formats', () => {
    const toolbar = renderToolbar()
    const buttons = within(toolbar).getAllByRole('button')
    const [first] = buttons
    const last = buttons.at(-1)
    if (!first || !last) throw new Error('missing formats')
    act(() => {
      first.focus()
    })

    fireEvent.keyDown(first, { key: 'End' })
    expect(document.activeElement).toBe(last)
    fireEvent.keyDown(last, { key: 'Home' })
    expect(document.activeElement).toBe(first)
  })

  // Alt+↑/↓ and the like are shortcuts of the page (Settings › Shortcuts)
  it.each([
    ['Alt+→', { key: 'ArrowRight', altKey: true }],
    ['Alt+←', { key: 'ArrowLeft', altKey: true }],
    ['Ctrl+End', { key: 'End', ctrlKey: true }],
    ['⌘+→', { key: 'ArrowRight', metaKey: true }]
  ])(
    'leaves %s to the page: the keyboard and the tab stop stay on the format',
    (_name, init) => {
      const toolbar = renderToolbar()
      const [first] = within(toolbar).getAllByRole('button')
      if (!first) throw new Error('missing formats')
      act(() => {
        first.focus()
      })

      const allowed = fireEvent.keyDown(first, init)

      expect(allowed).toBe(true)
      expect(document.activeElement).toBe(first)
      expect(tabStops(toolbar)).toEqual([first])
    }
  )
})

describe('FormatToolbar, its exit', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('leaves the keyboard and the pointer alone while it closes: its formats are out of the tab order and hidden from assistive technology', () => {
    jest.useFakeTimers()
    render(
      <ThemeProvider theme={theme}>
        <Composer
          placeholder="Message"
          attachLabel="Attach"
          sendLabel="Send"
          onSend={() => undefined}
          formatting={formatting}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
    act(() => {
      jest.advanceTimersByTime(70)
    })

    const closing = screen.getByTestId('composer-formatting')
    expect(closing.getAttribute('data-closing')).toBe('true')
    expect(closing.getAttribute('aria-hidden')).toBe('true')
    // Nothing in it can be reached by role, so nothing to tab to
    expect(within(closing).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
  })
})
