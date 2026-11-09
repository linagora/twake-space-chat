/** @jest-environment jsdom */
// The motion of the composer (Emil skills audit, Dxxx):
// - its emoji picker, opened tens of times a day, opens in 150 ms on the
//   curve of the app, closes at once, and its search has the keyboard as it
//   opens: « smi » typed at once lands in the search;
// - the format toolbar is drawn with its room: it does not arrive again each
//   time a room (or a thread window) opens.
import { act, fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { entranceOf, fadesAndMovesOf, withAncestors } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { EASE_OUT } from '../motion'
import { Composer } from './Composer'

const emoji = {
  buttonLabel: 'Emoji',
  picker: () => <input aria-label="Search emoji" />
}

const formatting = {
  label: 'Formatting',
  labelFor: (format: string) => format,
  onFormat: () => undefined,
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

describe('Composer, its format toolbar', () => {
  // The pane of a room, its composer with it, is drawn again for each room
  it('does not arrive again each time a room opens: drawn with it, it plays no entrance', () => {
    renderWithTheme(composer({ formatting }))

    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
    const entrances = withAncestors(toolbar).map(entranceOf)
    expect(entrances.filter(Boolean)).toEqual([])
  })
})
