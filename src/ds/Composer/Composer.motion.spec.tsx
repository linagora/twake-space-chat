/** @jest-environment jsdom */
// The motion of the composer (Emil skills audit, D633):
// - its emoji picker, opened tens of times a day, opens in 150 ms on the
//   curve of the app, closes at once, and its search has the keyboard as it
//   opens: « smi » typed at once lands in the search.
import { act, fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import {
  fadesAndMovesOf,
  preferReducedMotion,
  withAncestors
} from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
import { Composer, type ComposerProps } from './Composer'

const emoji = {
  buttonLabel: 'Emoji',
  picker: () => <input aria-label="Search emoji" />
}

const composer = (
  props: Partial<Parameters<typeof Composer>[0]> = {}
): ReactElement => (
  <Composer
    placeholder="Message"
    attachLabel="Attach"
    sendLabel="Send"
    onSend={() => undefined}
    {...props}
  />
)

describe('Composer, its emoji picker', () => {
  beforeEach(() => {
    // jsdom lays nothing out: a picker as tall as the real one
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(552)
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('gives the keyboard to its search as it opens, not once it has entered', () => {
    jest.useFakeTimers()
    renderWithTheme(composer({ emoji }))

    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))

    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Search emoji' })
    )
  })

  it('opens in 150 ms, on the curve of the app', () => {
    renderWithTheme(composer({ emoji }))

    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))

    const motions = withAncestors(
      screen.getByRole('textbox', { name: 'Search emoji' })
    ).flatMap(fadesAndMovesOf)
    expect(Math.max(0, ...motions.map(({ ms }) => ms))).toBe(150)
    expect(motions.map(({ easing }) => easing)).toContain(EASE_OUT)
  })

  it('closes at once: nothing waits for its exit', () => {
    jest.useFakeTimers()
    renderWithTheme(composer({ emoji }))
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))
    act(() => {
      jest.advanceTimersByTime(1000)
    })

    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search emoji' }), {
      key: 'Escape'
    })
    act(() => {
      jest.advanceTimersByTime(0)
    })

    // Gone from the page, its backdrop with it
    expect(screen.queryByLabelText('Search emoji')).toBeNull()
  })
})

// The tools of the row (« Aa », Scribe) animate their closing too (Emil
// rules, need of 2026-11-13): the group stays out of reach for the length of
// its exit, then goes.
const EXIT_MS = 140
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
const tools: Partial<ComposerProps> = { formatting, scribe, emoji }
const aa = (): HTMLElement => screen.getByRole('button', { name: 'Formatting' })
const chip = (): HTMLElement => screen.getByRole('button', { name: 'Scribe' })
const formats = (): HTMLElement | null =>
  screen.queryByTestId('composer-formatting')
const options = (): HTMLElement | null => screen.queryByTestId('scribe')
const wait = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

describe('Composer, its tools close with a motion', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    preferReducedMotion(false)
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('keeps the formats out of reach while they close, then removes them', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(aa())
    expect(formats()?.getAttribute('data-closing')).toBeNull()

    fireEvent.click(aa())
    wait(EXIT_MS / 2)

    const closing = formats()
    expect(closing?.getAttribute('data-closing')).toBe('true')
    expect(closing?.getAttribute('aria-hidden')).toBe('true')
    expect(getComputedStyle(closing as Element).pointerEvents).toBe('none')

    wait(EXIT_MS)
    expect(formats()).toBeNull()
  })

  it('removes the formats once their animation ends, without waiting for the timer', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(aa())
    fireEvent.click(aa())

    fireEvent.animationEnd(formats() as Element)

    expect(formats()).toBeNull()
  })

  it('keeps Scribe out of reach while it closes, then removes it', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(chip())
    expect(options()?.getAttribute('data-closing')).toBeNull()

    fireEvent.click(chip())
    wait(EXIT_MS / 2)

    const closing = options()
    expect(closing?.getAttribute('data-closing')).toBe('true')
    expect(closing?.getAttribute('aria-hidden')).toBe('true')
    expect(getComputedStyle(closing as Element).pointerEvents).toBe('none')

    wait(EXIT_MS)
    expect(options()).toBeNull()
  })

  it('brings the formats back when « Aa » is pressed again during the exit: one group, not closing', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(aa())
    fireEvent.click(aa())
    wait(EXIT_MS / 2)

    fireEvent.click(aa())
    wait(EXIT_MS * 2)

    expect(screen.getAllByTestId('composer-formatting')).toHaveLength(1)
    expect(formats()?.getAttribute('data-closing')).toBeNull()
    expect(formats()?.getAttribute('aria-hidden')).not.toBe('true')
  })

  it('brings Scribe back when it is pressed again during the exit', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(chip())
    fireEvent.click(chip())
    wait(EXIT_MS / 2)

    fireEvent.click(chip())
    wait(EXIT_MS * 2)

    expect(screen.getAllByTestId('scribe')).toHaveLength(1)
    expect(options()?.getAttribute('data-closing')).toBeNull()
  })

  it('folds the formats with a motion as Scribe unfolds: only one group is not closing', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(aa())

    fireEvent.click(chip())

    expect(formats()?.getAttribute('data-closing')).toBe('true')
    expect(options()).toBeTruthy()
    expect(options()?.getAttribute('data-closing')).toBeNull()
    wait(EXIT_MS + 50)
    expect(formats()).toBeNull()
    expect(options()).toBeTruthy()
  })

  it('folds Scribe with a motion as the formats unfold', () => {
    renderWithTheme(composer(tools))
    fireEvent.click(chip())

    fireEvent.click(aa())

    expect(options()?.getAttribute('data-closing')).toBe('true')
    expect(formats()?.getAttribute('data-closing')).toBeNull()
    wait(EXIT_MS + 50)
    expect(options()).toBeNull()
  })

  it('never changes the height of the row: the group lives in the same bar before, during and after', () => {
    renderWithTheme(composer(tools))
    const bar = screen.getByTestId('composer-bar')
    fireEvent.click(aa())
    expect(bar.contains(formats())).toBe(true)

    fireEvent.click(aa())
    expect(screen.getByTestId('composer-bar')).toBe(bar)
    expect(bar.contains(formats())).toBe(true)

    wait(EXIT_MS + 50)
    expect(screen.getByTestId('composer-bar')).toBe(bar)
  })

  it('removes the group at once for a reader who prefers reduced motion', () => {
    preferReducedMotion(true)
    renderWithTheme(composer(tools))
    fireEvent.click(aa())

    fireEvent.click(aa())

    expect(formats()).toBeNull()
    expect(document.querySelector('[data-closing]')).toBeNull()
  })

  it('leaves no closing group behind for a reader who prefers reduced motion, Scribe too', () => {
    preferReducedMotion(true)
    renderWithTheme(composer(tools))
    fireEvent.click(chip())

    fireEvent.click(chip())

    expect(options()).toBeNull()
    expect(document.querySelector('[data-closing]')).toBeNull()
  })
})

// A press answers the finger at once: the small buttons of the row and Send
// shrink a little under it.
describe('Composer, its buttons under the finger', () => {
  const hasPressScale = (element: HTMLElement): boolean => {
    const css = Array.from(document.styleSheets)
      .flatMap(sheet => Array.from(sheet.cssRules))
      .map(rule => rule.cssText)
      .join('\n')
    return Array.from(element.classList).some(name =>
      new RegExp(`\\.${name}:active[^{]*\\{[^}]*scale\\(0\\.97\\)`).test(css)
    )
  }

  it.each(['Attach', 'Scribe', 'Formatting', 'Emoji'])(
    'presses « %s » down to 0.97',
    name => {
      renderWithTheme(composer({ ...tools, onAttach: () => undefined }))

      expect(hasPressScale(screen.getByRole('button', { name }))).toBe(true)
    }
  )

  it('presses Send down to 0.97', () => {
    renderWithTheme(composer(tools))
    const field = screen.getByRole('textbox', { name: 'Message' })
    field.focus()
    field.textContent = 'hello'
    const node = field.firstChild ?? field
    document.getSelection()?.setBaseAndExtent(node, 5, node, 5)
    fireEvent.input(field)

    expect(hasPressScale(screen.getByRole('button', { name: 'Send' }))).toBe(
      true
    )
  })
})
