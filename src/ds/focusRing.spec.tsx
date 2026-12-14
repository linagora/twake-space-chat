/** @jest-environment jsdom */
// One focus outline per field. MUI 9.6 draws `theme.focusVisible` on the
// root of any focused InputBase: a bare one inside a pill or a card got a
// square ring of its own around the inner input. The outer shape keeps its
// own line (or none); a control reached by the keyboard keeps its ring.
import { act, fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { renderWithTheme } from '@/test/renderWithTheme'

import { Composer } from './Composer/Composer'
import { SearchField } from './SearchField/SearchField'
import { Spotlight } from './Spotlight/Spotlight'

/** Whether jsdom reads an outline set by the stylesheet (a spec on air). */
const outlineOf = (element: Element): string =>
  getComputedStyle(element).outlineStyle

/** The element and its ancestors, up to `boundary` excluded, drawing an outline. */
function ringsFrom(input: Element, boundary: Element): Element[] {
  const rings: Element[] = []
  for (let el: Element | null = input; el && el !== boundary;) {
    if (!['', 'none'].includes(outlineOf(el))) rings.push(el)
    el = el.parentElement
  }
  return rings
}

const inEnglish = (ui: ReactElement): ReactElement => (
  <I18n
    lang="en"
    defaultLang="en"
    dictRequire={() => ({})}
    polyglot={null}
    context={null}
  >
    {ui}
  </I18n>
)

const noop = (): undefined => undefined

const CASES: [string, () => ReactElement, () => HTMLElement, string][] = [
  [
    'the search field of the room list',
    () => <SearchField placeholder="Search" />,
    () => screen.getByPlaceholderText('Search'),
    '.MuiPaper-root'
  ],
  [
    'the Spotlight',
    () => (
      <Spotlight
        data-testid="quick-switcher"
        label="Spotchat"
        placeholder="Search"
        value=""
        onChange={noop}
        onKeyDown={noop}
        inputRef={null}
        inputProps={{}}
        hints={[]}
        onClose={noop}
      >
        <p>Results</p>
      </Spotlight>
    ),
    () => screen.getByRole('textbox', { name: 'Spotchat' }),
    '[role="dialog"]'
  ],
  [
    'the code card of the composer',
    () => (
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={noop}
        initialText={'```\ncode\n```'}
        formatting={{
          label: 'Formatting',
          labelFor: f => f,
          codeLabel: 'Code field',
          removeCodeLabel: 'Remove the code block',
          linkDialog: {
            title: 'Add a link',
            textLabel: 'Text',
            urlLabel: 'Address',
            invalidLabel: 'Not a web address',
            confirmLabel: 'Add',
            cancelLabel: 'Cancel'
          }
        }}
      />
    ),
    () => screen.getByRole('textbox', { name: 'Code field' }),
    '[data-testid="composer-code-card"]'
  ]
]

describe('a focused text field draws no ring around its inner input', () => {
  it.each(CASES)('%s', (_name, ui, input, boundary) => {
    const { container } = renderWithTheme(inEnglish(ui()))
    const field = input()
    act(() => {
      field.focus()
    })

    const edge = field.closest(boundary) ?? container
    expect(document.activeElement).toBe(field)
    expect(ringsFrom(field, edge)).toEqual([])
  })
})

describe('the app theme still draws a ring on a control reached by keyboard', () => {
  it('a button focused with the keyboard has an outline', () => {
    renderWithTheme(<Button>Send</Button>)
    const button = screen.getByRole('button', { name: 'Send' })
    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => {
      button.focus()
    })

    expect(button.className).toContain('Mui-focusVisible')
    expect(['', 'none']).not.toContain(outlineOf(button))
  })
})
